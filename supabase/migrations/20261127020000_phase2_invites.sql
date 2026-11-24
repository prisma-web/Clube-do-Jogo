-- Phase 2 invites (docs/product-direction.md §3): link and/or short code, like Discord.
--
-- club_invites gains code_hash (sha256 hex of the normalized 8-character Crockford base32 code,
-- unique, optional); expires_at NULL means "never" and max_uses NULL means "unlimited"; the
-- max_uses ceiling goes from 50 to 100. Existing rows are untouched and stay valid.
--
-- The link token keeps the format the current routes use (43 base64url characters, token_hash =
-- sha256 hex), so /convite/<token>, GET/POST /api/invites/<token> and accept_club_invite keep
-- working for old and new invites. Neither the token nor the code is stored: both are returned
-- once by create_club_invite.
--
-- A code has 40 bits, so every code lookup requires a signed-in session and consumes the
-- 'invite' request bucket (10 per minute). A token has 256 bits: preview_club_invite accepts it
-- from anon too, because the invite page is shown before sign-in. It returns only what the
-- invite page shows (club name, member count, up to five member names/avatars, the inviter).
--
-- An unknown token or code is not an error: preview_club_invite and redeem_club_invite return
-- NULL ("convite não encontrado"; also for malformed input and archived clubs). This is on
-- purpose: a raised error rolls the request's transaction back, and with it the rate-limit
-- count, so wrong guesses would never be counted.
--
-- Stable errors (ERRCODE P0001, message = key, hint = Portuguese text):
--   invite_revoked         revoked by an admin or its creator
--   invite_expired         past expires_at
--   invite_exhausted       uses reached max_uses
--   invite_banned          the caller is banned from the club (needs unban first, then an invite)
--   invite_email_mismatch  legacy e-mail bound invite used by another account
--   invite_not_allowed     members cannot invite in this club (club_settings.member_invites)
--   invite_invalid_options expires_in outside 30 min..30 days or max_uses outside 1..100
--   invite_limit_reached   50 active invites in the club
--   member_limit_reached   the club is at its plan's member limit
--   rate_limited           too many invite calls in one minute
-- 42501 'Authentication required' / 'Membership required' / 'Action not permitted' as before.
BEGIN;

ALTER TABLE public.club_invites ALTER COLUMN expires_at DROP NOT NULL;
ALTER TABLE public.club_invites ALTER COLUMN max_uses DROP NOT NULL;
ALTER TABLE public.club_invites DROP CONSTRAINT IF EXISTS club_invites_max_uses_check;
ALTER TABLE public.club_invites ADD CONSTRAINT club_invites_max_uses_check CHECK (max_uses IS NULL OR max_uses BETWEEN 1 AND 100);
ALTER TABLE public.club_invites ADD COLUMN IF NOT EXISTS code_hash text;
ALTER TABLE public.club_invites DROP CONSTRAINT IF EXISTS club_invites_code_hash_format;
ALTER TABLE public.club_invites ADD CONSTRAINT club_invites_code_hash_format CHECK (code_hash IS NULL OR code_hash ~ '^[0-9a-f]{64}$');
CREATE UNIQUE INDEX IF NOT EXISTS club_invites_code_hash_key ON public.club_invites (code_hash) WHERE code_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS club_invites_club_created ON public.club_invites (club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS club_invites_invited_by ON public.club_invites (invited_by);

-- Crockford base32 normalization: upper case, separators removed, O -> 0, I/L -> 1.
-- Returns NULL when the result is not exactly 8 valid characters.
CREATE OR REPLACE FUNCTION public.normalize_invite_code(raw text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT CASE WHEN c ~ '^[0-9A-HJKMNP-TV-Z]{8}$' THEN c END
 FROM (SELECT translate(upper(regexp_replace(coalesce(raw, ''), '[\s-]', '', 'g')), 'OIL', '011') AS c) n;
$$;

-- Resolves a link token or a short code to the invite id (NULL when it matches nothing).
-- Codes need a session and are rate limited; see the header.
CREATE OR REPLACE FUNCTION public.resolve_club_invite(token_or_code text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE code text; found uuid;
BEGIN
 IF token_or_code IS NULL OR char_length(token_or_code) > 64 THEN RETURN NULL; END IF;
 IF btrim(token_or_code) ~ '^[A-Za-z0-9_-]{43}$' THEN
  SELECT i.id INTO found FROM club_invites i
  WHERE i.token_hash = encode(sha256(convert_to(btrim(token_or_code), 'UTF8')), 'hex');
  RETURN found;
 END IF;
 code = normalize_invite_code(token_or_code);
 IF code IS NULL THEN RETURN NULL; END IF;
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF NOT consume_request_limit('invite') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas tentativas. Aguarde um minuto e tente de novo.';
 END IF;
 SELECT i.id INTO found FROM club_invites i WHERE i.code_hash = encode(sha256(convert_to(code, 'UTF8')), 'hex');
 RETURN found;
END $$;

-- Raises the stable error for an existing invite that cannot be used any more.
CREATE OR REPLACE FUNCTION public.assert_invite_usable(invitation public.club_invites) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = public AS $$
BEGIN
 IF invitation.revoked_at IS NOT NULL THEN
  RAISE EXCEPTION 'invite_revoked' USING ERRCODE = 'P0001', HINT = 'Este convite foi revogado. Peça um novo.';
 ELSIF invitation.expires_at IS NOT NULL AND invitation.expires_at <= now() THEN
  RAISE EXCEPTION 'invite_expired' USING ERRCODE = 'P0001', HINT = 'Este convite expirou. Peça um novo.';
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public.create_club_invite(
  target_club uuid, expires_in integer DEFAULT 604800, max_uses integer DEFAULT NULL, with_code boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_variable
DECLARE
 actor text := club_role(target_club);
 alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
 raw bytea; token text; code text; created club_invites; attempt integer := 0;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
 IF actor = 'member' AND NOT coalesce((SELECT s.member_invites FROM club_settings s WHERE s.club_id = target_club), false) THEN
  RAISE EXCEPTION 'invite_not_allowed' USING ERRCODE = 'P0001', HINT = 'Neste clube só administradores criam convites.';
 END IF;
 IF (expires_in IS NOT NULL AND expires_in NOT BETWEEN 1800 AND 2592000)
    OR (max_uses IS NOT NULL AND max_uses NOT BETWEEN 1 AND 100) THEN
  RAISE EXCEPTION 'invite_invalid_options' USING ERRCODE = 'P0001',
    HINT = 'Validade entre 30 minutos e 30 dias (ou nunca) e de 1 a 100 usos (ou ilimitado).';
 END IF;
 IF NOT consume_request_limit('invite') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitos convites em pouco tempo. Aguarde um minuto.';
 END IF;
 PERFORM 1 FROM clubs c WHERE c.id = target_club FOR UPDATE;
 IF (SELECT count(*) FROM club_invites i WHERE i.club_id = target_club AND i.revoked_at IS NULL
       AND (i.expires_at IS NULL OR i.expires_at > now()) AND (i.max_uses IS NULL OR i.uses < i.max_uses)) >= 50 THEN
  RAISE EXCEPTION 'invite_limit_reached' USING ERRCODE = 'P0001', HINT = 'O clube já tem 50 convites ativos. Revogue algum antes de criar outro.';
 END IF;
 -- 32 random bytes as base64url without padding: the 43-character token of the current routes.
 raw = uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
 token = rtrim(translate(encode(raw, 'base64'), '+/' || chr(10), '-_'), '=');
 LOOP
  IF coalesce(with_code, true) THEN
   -- Bytes 0-5 and 10-11 of a v4 UUID are fully random (6 and 8 carry version/variant bits).
   raw = uuid_send(gen_random_uuid());
   SELECT string_agg(substr(alphabet, (get_byte(raw, b) & 31) + 1, 1), '' ORDER BY n) INTO code
   FROM unnest(ARRAY[0, 1, 2, 3, 4, 5, 10, 11]) WITH ORDINALITY AS t(b, n);
  END IF;
  BEGIN
   INSERT INTO club_invites (club_id, token_hash, invited_by, expires_at, max_uses, code_hash)
   VALUES (target_club, encode(sha256(convert_to(token, 'UTF8')), 'hex'), auth.uid(),
     CASE WHEN expires_in IS NULL THEN NULL ELSE now() + make_interval(secs => expires_in) END, max_uses,
     CASE WHEN code IS NULL THEN NULL ELSE encode(sha256(convert_to(code, 'UTF8')), 'hex') END)
   RETURNING * INTO created;
   EXIT;
  EXCEPTION WHEN unique_violation THEN
   attempt = attempt + 1;
   IF attempt >= 5 THEN RAISE; END IF;
  END;
 END LOOP;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (target_club, auth.uid(), 'invite.create', jsonb_build_object('invite_id', created.id, 'max_uses', max_uses, 'expires_at', created.expires_at));
 RETURN jsonb_build_object('id', created.id, 'token', token, 'path', '/convite/' || token,
   'code', code, 'code_display', CASE WHEN code IS NULL THEN NULL ELSE substr(code, 1, 4) || '-' || substr(code, 5, 4) END,
   'expires_at', created.expires_at, 'max_uses', created.max_uses, 'uses', created.uses, 'created_at', created.created_at);
END $$;

-- What the invite page shows, or NULL when there is no such invite. Readable without
-- membership; a token works without a session.
-- VOLATILE on purpose: a code lookup writes to the request-limit counter.
CREATE OR REPLACE FUNCTION public.preview_club_invite(token_or_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE invitation club_invites; club clubs; mine text; target uuid := resolve_club_invite(token_or_code);
BEGIN
 SELECT i.* INTO invitation FROM club_invites i WHERE i.id = target;
 SELECT c.* INTO club FROM clubs c WHERE c.id = invitation.club_id AND c.archived_at IS NULL;
 IF invitation.id IS NULL OR club.id IS NULL THEN RETURN NULL; END IF;
 PERFORM assert_invite_usable(invitation);
 IF auth.uid() IS NOT NULL THEN
  SELECT m.status INTO mine FROM club_memberships m WHERE m.club_id = club.id AND m.user_id = auth.uid();
 END IF;
 IF invitation.max_uses IS NOT NULL AND invitation.uses >= invitation.max_uses AND mine IS DISTINCT FROM 'active' THEN
  RAISE EXCEPTION 'invite_exhausted' USING ERRCODE = 'P0001', HINT = 'Este convite já foi usado o máximo de vezes. Peça um novo.';
 END IF;
 RETURN jsonb_build_object(
  'club', jsonb_build_object('name', club.name, 'slug', club.slug),
  'member_count', (SELECT count(*) FROM club_memberships m WHERE m.club_id = club.id AND m.status = 'active'),
  'members', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'avatar_url', s.avatar_url, 'avatar_crop', s.avatar_crop) ORDER BY s.rank, s.joined_at), '[]'::jsonb)
              FROM (SELECT p.name, p.avatar_url, p.avatar_crop, m.joined_at,
                           CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END AS rank
                    FROM club_memberships m JOIN profiles p ON p.id = m.user_id
                    WHERE m.club_id = club.id AND m.status = 'active'
                    ORDER BY rank, m.joined_at LIMIT 5) s),
  'inviter', (SELECT jsonb_build_object('name', coalesce(p.name, 'Um membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop)
              FROM profiles p WHERE p.id = invitation.invited_by),
  'expires_at', invitation.expires_at,
  'membership', mine,
  'requires_email', invitation.email IS NOT NULL);
END $$;

-- Joins the club (or reactivates a 'left'/'removed' membership as plain member); NULL when
-- there is no such invite. Idempotent for an active member: no use is consumed.
CREATE OR REPLACE FUNCTION public.redeem_club_invite(token_or_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE invitation club_invites; club clubs; existing club_memberships; total integer; cap integer; target uuid;
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 target = resolve_club_invite(token_or_code);
 SELECT i.* INTO invitation FROM club_invites i WHERE i.id = target;
 SELECT c.* INTO club FROM clubs c WHERE c.id = invitation.club_id AND c.archived_at IS NULL FOR UPDATE;
 IF invitation.id IS NULL OR club.id IS NULL THEN RETURN NULL; END IF;
 SELECT i.* INTO invitation FROM club_invites i WHERE i.id = target FOR UPDATE;
 PERFORM assert_invite_usable(invitation);
 IF invitation.email IS NOT NULL AND lower(invitation.email) <> lower(coalesce(auth.jwt()->>'email', '')) THEN
  RAISE EXCEPTION 'invite_email_mismatch' USING ERRCODE = 'P0001', HINT = 'Este convite foi enviado para outro e-mail. Entre com a conta convidada.';
 END IF;
 SELECT m.* INTO existing FROM club_memberships m WHERE m.club_id = club.id AND m.user_id = auth.uid();
 IF existing.status = 'banned' THEN
  RAISE EXCEPTION 'invite_banned' USING ERRCODE = 'P0001', HINT = 'Sua participação neste clube foi bloqueada por um administrador.';
 END IF;
 IF existing.status = 'active' THEN
  RETURN jsonb_build_object('club_id', club.id, 'slug', club.slug, 'name', club.name, 'joined', false, 'already_member', true);
 END IF;
 IF invitation.max_uses IS NOT NULL AND invitation.uses >= invitation.max_uses THEN
  RAISE EXCEPTION 'invite_exhausted' USING ERRCODE = 'P0001', HINT = 'Este convite já foi usado o máximo de vezes. Peça um novo.';
 END IF;
 SELECT CASE WHEN EXISTS (SELECT 1 FROM club_boosts b WHERE b.club_id = club.id AND b.revoked_at IS NULL AND b.starts_at <= now() AND b.ends_at > now())
             THEN 50 ELSE s.free_members END INTO cap FROM platform_settings s;
 SELECT count(*) INTO total FROM club_memberships m WHERE m.club_id = club.id AND m.status = 'active';
 IF total >= cap THEN
  RAISE EXCEPTION 'member_limit_reached' USING ERRCODE = 'P0001', DETAIL = cap::text,
    HINT = 'O clube atingiu o limite de membros. Peça a um administrador para liberar uma vaga.';
 END IF;
 INSERT INTO club_memberships (club_id, user_id) VALUES (club.id, auth.uid())
 ON CONFLICT (club_id, user_id) DO UPDATE SET status = 'active', role = 'member';
 UPDATE club_invites i SET uses = i.uses + 1 WHERE i.id = invitation.id;
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (club.id, auth.uid(), 'invite.accept', jsonb_build_object('invite_id', invitation.id));
 RETURN jsonb_build_object('club_id', club.id, 'slug', club.slug, 'name', club.name, 'joined', true, 'already_member', false);
END $$;

-- Admins and the owner see every invite of the club; a plain member sees the ones they created.
-- Active invites only unless include_inactive. Never returns the token or the code.
CREATE OR REPLACE FUNCTION public.list_club_invites(target_club uuid, include_inactive boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE actor text := club_role(target_club);
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE = '42501'; END IF;
 RETURN (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', v.id, 'created_at', v.created_at, 'expires_at', v.expires_at, 'max_uses', v.max_uses, 'uses', v.uses,
    'has_code', v.code_hash IS NOT NULL, 'email', v.email, 'revoked_at', v.revoked_at, 'status', v.status,
    'invited_by', jsonb_build_object('id', v.invited_by, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop)
   ) ORDER BY (v.status = 'active') DESC, v.created_at DESC), '[]'::jsonb)
  FROM (SELECT i.*, CASE WHEN i.revoked_at IS NOT NULL THEN 'revoked'
                         WHEN i.expires_at IS NOT NULL AND i.expires_at <= now() THEN 'expired'
                         WHEN i.max_uses IS NOT NULL AND i.uses >= i.max_uses THEN 'exhausted'
                         ELSE 'active' END AS status
        FROM club_invites i
        WHERE i.club_id = target_club AND (actor IN ('owner', 'admin') OR i.invited_by = auth.uid())
        ORDER BY i.created_at DESC LIMIT 200) v
  LEFT JOIN profiles p ON p.id = v.invited_by
  WHERE include_inactive OR v.status = 'active');
END $$;

-- Same signature as before; now the invite's creator may revoke it too, and it is idempotent.
CREATE OR REPLACE FUNCTION public.revoke_club_invite(target_invite uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE invitation club_invites; actor text;
BEGIN
 SELECT i.* INTO invitation FROM club_invites i WHERE i.id = target_invite;
 actor = club_role(invitation.club_id);
 IF actor IS NULL OR (actor NOT IN ('owner', 'admin') AND invitation.invited_by IS DISTINCT FROM auth.uid()) THEN
  RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501';
 END IF;
 UPDATE club_invites i SET revoked_at = now() WHERE i.id = target_invite AND i.revoked_at IS NULL;
 IF FOUND THEN
  INSERT INTO club_audit_events (club_id, actor_id, action, payload)
  VALUES (invitation.club_id, auth.uid(), 'invite.revoke', jsonb_build_object('invite_id', target_invite));
 END IF;
END $$;

-- "Convite aceito" for the inviter. On the uses counter so the legacy accept_club_invite and
-- redeem_club_invite both report it; the person who joined is the session user.
CREATE OR REPLACE FUNCTION public.notify_invite_accepted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE club clubs; joined_name text;
BEGIN
 IF auth.uid() IS NULL OR auth.uid() = NEW.invited_by THEN RETURN NULL; END IF;
 SELECT c.* INTO club FROM clubs c WHERE c.id = NEW.club_id;
 SELECT coalesce(nullif(btrim(p.name), ''), 'Alguém') INTO joined_name FROM profiles p WHERE p.id = auth.uid();
 IF NOT EXISTS (SELECT 1 FROM club_memberships m WHERE m.club_id = NEW.club_id AND m.user_id = NEW.invited_by AND m.status = 'active') THEN
  RETURN NULL;
 END IF;
 PERFORM notify_users(ARRAY[NEW.invited_by], NEW.club_id, 'invite_accepted', auth.uid(),
  jsonb_build_object('invite_id', NEW.id, 'actor_name', coalesce(joined_name, 'Alguém'), 'club_name', club.name, 'club_slug', club.slug),
  '/c/' || club.slug || '/membros',
  coalesce(joined_name, 'Alguém') || ' entrou no clube · ' || club.name, 'Seu convite foi aceito.',
  'invite-accepted:' || NEW.id || ':' || auth.uid());
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS notify_invite_accepted ON public.club_invites;
CREATE TRIGGER notify_invite_accepted AFTER UPDATE OF uses ON public.club_invites
  FOR EACH ROW WHEN (NEW.uses > OLD.uses) EXECUTE FUNCTION public.notify_invite_accepted();

REVOKE ALL ON FUNCTION public.normalize_invite_code(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resolve_club_invite(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assert_invite_usable(public.club_invites) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_invite_accepted() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_club_invite(uuid, integer, integer, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.preview_club_invite(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.redeem_club_invite(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_club_invites(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_club_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.normalize_invite_code(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_club_invite(uuid, integer, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.preview_club_invite(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.redeem_club_invite(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_club_invites(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_club_invite(uuid) TO authenticated, service_role;

COMMIT;
