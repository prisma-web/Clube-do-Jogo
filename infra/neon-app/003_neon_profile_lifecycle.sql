CREATE OR REPLACE FUNCTION private.api_caller()
 RETURNS text
 LANGUAGE sql
 STABLE
AS $function$
 SELECT coalesce(nullif(current_setting('role', true), 'none'), session_user::text);
$function$;

REVOKE ALL ON FUNCTION private.api_caller() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ensure_profile(p_user_id uuid, p_display_name text DEFAULT NULL, p_avatar_url text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 caller text := private.api_caller();
 avatar text := nullif(btrim(p_avatar_url), '');
 existing profiles;
BEGIN
 IF p_user_id IS NULL THEN RAISE EXCEPTION 'User id required' USING ERRCODE = '22004'; END IF;
 IF caller IN ('anon', 'anonymous') THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF caller = 'authenticated' AND (auth.uid() IS DISTINCT FROM p_user_id OR NOT session_assured()) THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
 END IF;
 IF EXISTS (SELECT 1 FROM private.deleted_accounts d WHERE d.user_id = p_user_id) THEN
  RAISE EXCEPTION 'Account deleted' USING ERRCODE = '42501';
 END IF;
 SELECT * INTO existing FROM profiles WHERE id = p_user_id;
 IF FOUND THEN
  IF existing.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Account deleted' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('id', existing.id, 'created', false);
 END IF;
 IF avatar IS NOT NULL AND (char_length(avatar) > 2048 OR avatar !~ '^(https:)?//[^[:space:]]+$') THEN
  avatar := NULL;
 END IF;
 INSERT INTO profiles (id, name, email, avatar_url)
 VALUES (
  p_user_id,
  left(coalesce(nullif(btrim(p_display_name), ''), 'Membro'), 100),
  CASE WHEN auth.uid() = p_user_id THEN nullif(lower(btrim(auth.jwt()->>'email')), '') END,
  avatar)
 ON CONFLICT (id) DO NOTHING;
 RETURN jsonb_build_object('id', p_user_id, 'created', FOUND);
END $function$;

REVOKE ALL ON FUNCTION public.ensure_profile(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_profile(uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delete_user_account_data(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 caller text := private.api_caller();
 fk record;
 held text[] := '{}';
 hits bigint;
 owned text;
BEGIN
 IF caller IN ('anon', 'anonymous', 'authenticated') THEN
  RAISE EXCEPTION 'Service role required' USING ERRCODE = '42501';
 END IF;
 PERFORM c.id FROM clubs c JOIN club_memberships m ON m.club_id = c.id
 WHERE m.user_id = p_user_id AND m.role = 'owner' AND m.status = 'active'
 ORDER BY c.id FOR UPDATE OF c;
 INSERT INTO private.deleted_accounts (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
 IF to_regclass('private.explore_cache') IS NOT NULL THEN DELETE FROM private.explore_cache; END IF;
 PERFORM 1 FROM profiles WHERE id = p_user_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('user_id', p_user_id, 'outcome', 'absent'); END IF;

 SELECT string_agg(c.slug, ', ' ORDER BY c.slug) INTO owned
 FROM club_memberships m JOIN clubs c ON c.id = m.club_id
 WHERE m.user_id = p_user_id AND m.role = 'owner' AND m.status = 'active'
   AND EXISTS (SELECT 1 FROM club_memberships o
               WHERE o.club_id = m.club_id AND o.user_id <> p_user_id AND o.status = 'active');
 IF owned IS NOT NULL THEN
  RAISE EXCEPTION 'Transfer club ownership before deleting the account: %', owned USING ERRCODE = 'P0001';
 END IF;
 UPDATE clubs c SET archived_at = now()
 FROM club_memberships m
 WHERE m.club_id = c.id AND m.user_id = p_user_id AND m.role = 'owner' AND m.status = 'active' AND c.archived_at IS NULL;

 FOR fk IN
  SELECT c.conrelid::regclass AS owner, a.attname AS col, a.attnotnull AS required, c.confdeltype AS action
  FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
  WHERE c.contype = 'f' AND c.confrelid = 'public.profiles'::regclass AND cardinality(c.conkey) = 1
    AND c.confdeltype IN ('a', 'r')
  ORDER BY c.conrelid::regclass::text, a.attname
 LOOP
  IF fk.action = 'r' THEN
   EXECUTE format('SELECT count(*) FROM %s WHERE %I = $1', fk.owner, fk.col) INTO hits USING p_user_id;
   IF hits > 0 THEN held := held || format('%s.%s', fk.owner, fk.col); END IF;
  ELSIF fk.required THEN
   EXECUTE format('DELETE FROM %s WHERE %I = $1', fk.owner, fk.col) USING p_user_id;
  ELSE
   EXECUTE format('UPDATE %s SET %I = NULL WHERE %I = $1', fk.owner, fk.col, fk.col) USING p_user_id;
  END IF;
 END LOOP;

 IF cardinality(held) = 0 THEN
  DELETE FROM profiles WHERE id = p_user_id;
  RETURN jsonb_build_object('user_id', p_user_id, 'outcome', 'deleted');
 END IF;

 PERFORM set_config('clube.registro', 'restore', true);
 FOR fk IN
  SELECT c.conrelid::regclass AS owner, a.attname AS col, c.confdeltype AS action
  FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
  WHERE c.contype = 'f' AND c.confrelid = 'public.profiles'::regclass AND cardinality(c.conkey) = 1
    AND c.confdeltype IN ('c', 'n', 'd')
  ORDER BY c.conrelid::regclass::text, a.attname
 LOOP
  IF fk.action = 'c' THEN
   EXECUTE format('DELETE FROM %s WHERE %I = $1', fk.owner, fk.col) USING p_user_id;
  ELSE
   EXECUTE format('UPDATE %s SET %I = NULL WHERE %I = $1', fk.owner, fk.col, fk.col) USING p_user_id;
  END IF;
 END LOOP;
 PERFORM set_config('clube.registro', '', true);

 FOR fk IN
  SELECT c.conrelid::regclass AS owner, a.attname AS col
  FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
  WHERE c.contype = 'f' AND c.confrelid = 'public.profiles'::regclass AND cardinality(c.conkey) = 1
    AND c.confdeltype <> 'r'
 LOOP
  EXECUTE format('SELECT count(*) FROM %s WHERE %I = $1', fk.owner, fk.col) INTO hits USING p_user_id;
  IF hits > 0 THEN
   RAISE EXCEPTION 'Account data left in %.% after anonymizing', fk.owner, fk.col USING ERRCODE = 'P0001';
  END IF;
 END LOOP;

 UPDATE profiles SET
  name = 'Conta excluída', email = NULL, avatar_url = NULL, avatar_crop = NULL, bio = NULL,
  backdrop_tone = NULL, backdrop_game_ids = NULL, backdrop_framing = NULL, backdrop_intensity = NULL,
  backdrop_cuts = NULL, favorite_genres = NULL, profile_theme = NULL, deleted_at = now()
 WHERE id = p_user_id;
 RETURN jsonb_build_object('user_id', p_user_id, 'outcome', 'anonymized', 'kept_for', to_jsonb(held));
END $function$;

REVOKE ALL ON FUNCTION public.delete_user_account_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_account_data(uuid) TO service_role;

DO $$
DECLARE
  patch record;
  body text;
BEGIN
  FOR patch IN
    SELECT * FROM (VALUES
      ('public.public_profile(uuid)', 'WHERE p.id = target_user;', 'WHERE p.id = target_user AND p.deleted_at IS NULL;'),
      ('public.can_view_profile(uuid)', 'FROM profiles p WHERE p.id = target_user)', 'FROM profiles p WHERE p.id = target_user AND p.deleted_at IS NULL)'),
      ('public.follow_user(uuid)', 'FROM profiles p WHERE p.id = target_user)', 'FROM profiles p WHERE p.id = target_user AND p.deleted_at IS NULL)'),
      ('public.trending_signals(integer,numeric,integer,integer,integer)', $old$AND (to_jsonb(u)->>'deleted_at') IS NULL$old$,
       $new$AND (to_jsonb(u)->>'deleted_at') IS NULL AND NOT EXISTS (SELECT 1 FROM private.deleted_accounts d WHERE d.user_id = u.id)$new$)
    ) v(fn, old, new)
  LOOP
    body := pg_get_functiondef(patch.fn::regprocedure);
    CONTINUE WHEN position(patch.new IN body) > 0;
    IF cardinality(string_to_array(body, patch.old)) <> 2 THEN
      RAISE EXCEPTION 'Cannot hide deleted accounts in %: expected one "%"', patch.fn, patch.old;
    END IF;
    EXECUTE replace(body, patch.old, patch.new);
  END LOOP;
END $$;
