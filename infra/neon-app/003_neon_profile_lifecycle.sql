CREATE OR REPLACE FUNCTION private.api_caller()
 RETURNS text
 LANGUAGE sql
 STABLE
AS $function$
 SELECT coalesce(nullif(current_setting('role', true), 'none'), session_user::text);
$function$;

REVOKE ALL ON FUNCTION private.api_caller() FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS profiles_deleted_idx ON public.profiles (id) WHERE deleted_at IS NOT NULL;

CREATE OR REPLACE FUNCTION private.deleted_account_ids()
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT coalesce(array_agg(x.id), '{}'::uuid[]) FROM (
  SELECT d.user_id AS id FROM private.deleted_accounts d
  UNION
  SELECT p.id FROM profiles p WHERE p.deleted_at IS NOT NULL) x;
$function$;

REVOKE ALL ON FUNCTION private.deleted_account_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.deleted_account_ids() TO anon, authenticated, service_role;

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
 PERFORM pg_advisory_xact_lock_shared(hashtextextended('neon_account_lifecycle:' || p_user_id::text, 0));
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
 PERFORM pg_advisory_xact_lock(hashtextextended('neon_account_lifecycle:' || p_user_id::text, 0));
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

CREATE OR REPLACE FUNCTION private.guard_deleted_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.deleted_at IS NULL AND EXISTS (SELECT 1 FROM private.deleted_accounts d WHERE d.user_id = NEW.id) THEN
   RAISE EXCEPTION 'Account deleted' USING ERRCODE = '42501';
  END IF;
 ELSIF OLD.deleted_at IS NOT NULL AND (NEW.deleted_at IS NULL OR private.api_caller() IN ('anon', 'anonymous', 'authenticated')) THEN
  RAISE EXCEPTION 'Account deleted' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION private.guard_deleted_profile() FROM PUBLIC;
CREATE OR REPLACE TRIGGER neon_guard_deleted_profile BEFORE INSERT OR UPDATE ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION private.guard_deleted_profile();

CREATE OR REPLACE FUNCTION private.assert_live_actor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 actor uuid;
 gone timestamptz;
BEGIN
 IF private.api_caller() NOT IN ('anon', 'anonymous', 'authenticated') THEN RETURN NEW; END IF;
 actor := auth.uid();
 IF actor IS NULL THEN RETURN NEW; END IF;
 SELECT p.deleted_at INTO gone FROM profiles p WHERE p.id = actor FOR KEY SHARE;
 IF gone IS NOT NULL OR EXISTS (SELECT 1 FROM private.deleted_accounts d WHERE d.user_id = actor) THEN
  RAISE EXCEPTION 'Account deleted' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION private.assert_live_actor() FROM PUBLIC;

DO $$
DECLARE
  owner regclass;
BEGIN
  FOR owner IN
    SELECT DISTINCT c.conrelid::regclass FROM pg_constraint c
    WHERE c.contype = 'f' AND c.confrelid = 'public.profiles'::regclass
    ORDER BY 1
  LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER neon_live_actor BEFORE INSERT OR UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION private.assert_live_actor()', owner);
  END LOOP;
END $$;

DO $$
DECLARE
  target record;
BEGIN
  FOR target IN
    SELECT 'public.profiles'::regclass AS owner, 'ARRAY[id]' AS people
    UNION ALL
    SELECT c.conrelid::regclass,
           'ARRAY[' || string_agg(DISTINCT quote_ident(a.attname), ', ') || ']'
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'public.profiles'::regclass AND cardinality(c.conkey) = 1 AND c.confdeltype = 'c'
    GROUP BY c.conrelid
  LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = target.owner) THEN
      RAISE EXCEPTION 'Cannot hide deleted accounts in %: row-level security is off', target.owner;
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS hide_deleted_accounts ON %s', target.owner);
    EXECUTE format(
      'CREATE POLICY hide_deleted_accounts ON %s AS RESTRICTIVE FOR SELECT TO anon, authenticated USING (NOT (%s && (SELECT private.deleted_account_ids())))',
      target.owner, target.people);
  END LOOP;
END $$;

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
       $new$AND (to_jsonb(u)->>'deleted_at') IS NULL AND NOT EXISTS (SELECT 1 FROM private.deleted_accounts d WHERE d.user_id = u.id)$new$),
      ('private.hidden_profile_ids()', 'SELECT private.blocked_pair_ids() || coalesce((',
       'SELECT private.blocked_pair_ids() || private.deleted_account_ids() || coalesce(('),
      ('public.my_followee_ids()', 'WHERE f.follower_id = auth.uid() AND session_assured()',
       'WHERE f.follower_id = auth.uid() AND session_assured() AND NOT (f.followee_id = ANY ((SELECT private.deleted_account_ids())::uuid[]))'),
      ('private.friend_ids()', 'NOT (f.id = ANY (private.blocked_pair_ids()))',
       'NOT (f.id = ANY (private.blocked_pair_ids() || private.deleted_account_ids()))'),
      ('public.social_profile_ids()', 'NOT (x.id = ANY (private.blocked_pair_ids()))',
       'NOT (x.id = ANY (private.blocked_pair_ids() || private.deleted_account_ids()))'),
      ('public.visible_profile_ids()', 'FROM club_memberships t WHERE t.club_id = ANY(shared);',
       'FROM club_memberships t WHERE t.club_id = ANY(shared) AND NOT (t.user_id = ANY ((SELECT private.deleted_account_ids())::uuid[]));'),
      ('public.readable_library_user_ids()', $old$WHERE b.club_id = ANY(shared) AND b.status = 'active'$old$,
       $new$WHERE b.club_id = ANY(shared) AND b.status = 'active' AND NOT (b.user_id = ANY ((SELECT private.deleted_account_ids())::uuid[]))$new$),
      ('private.listed_people(text)', 'WHERE NOT (p.id = ANY (me.blocked)) AND private.matches_search',
       'WHERE NOT (p.id = ANY (me.blocked)) AND p.deleted_at IS NULL AND private.matches_search'),
      ('private.suggested_people(integer,integer)', 'skipped uuid[] := private.blocked_pair_ids() || my_followees || me;',
       'skipped uuid[] := private.blocked_pair_ids() || private.deleted_account_ids() || my_followees || me;'),
      ('public.follow_counts(uuid)', 'FROM profiles p WHERE p.id = target_user;',
       'FROM profiles p WHERE p.id = target_user AND p.deleted_at IS NULL;'),
      ('public.follow_counts(uuid)', 'WHERE f.followee_id = target_user)',
       'WHERE f.followee_id = target_user AND NOT (f.follower_id = ANY ((SELECT private.deleted_account_ids())::uuid[])))'),
      ('public.follow_counts(uuid)', 'WHERE f.follower_id = target_user)',
       'WHERE f.follower_id = target_user AND NOT (f.followee_id = ANY ((SELECT private.deleted_account_ids())::uuid[])))'),
      ('public.profile_follows(uuid,text,integer)', $old$WHERE (direction = 'followers' AND f.followee_id = target_user) OR (direction = 'following' AND f.follower_id = target_user)$old$,
       $new$WHERE ((direction = 'followers' AND f.followee_id = target_user) OR (direction = 'following' AND f.follower_id = target_user)) AND NOT (ARRAY[f.follower_id, f.followee_id] && (SELECT private.deleted_account_ids()))$new$),
      ('public.my_follow_requests()', 'WHERE r.target_id = auth.uid() AND session_assured()',
       'WHERE r.target_id = auth.uid() AND session_assured() AND NOT (r.requester_id = ANY ((SELECT private.deleted_account_ids())::uuid[]))'),
      ('public.club_vote_participation(uuid)', $old$FROM club_memberships m WHERE m.club_id = target_club AND m.status = 'active'$old$,
       $new$FROM club_memberships m WHERE m.club_id = target_club AND m.status = 'active' AND NOT (m.user_id = ANY ((SELECT private.deleted_account_ids())::uuid[]))$new$),
      ('public.preview_club_invite(text)', $old$FROM club_memberships m WHERE m.club_id = club.id AND m.status = 'active')$old$,
       $new$FROM club_memberships m WHERE m.club_id = club.id AND m.status = 'active' AND NOT (m.user_id = ANY ((SELECT private.deleted_account_ids())::uuid[])))$new$),
      ('public.preview_club_invite(text)', 'JOIN profiles p ON p.id = m.user_id',
       'JOIN profiles p ON p.id = m.user_id AND p.deleted_at IS NULL'),
      ('public.explore_home()', $old$THEN '{}'::uuid[] ELSE private.hidden_profile_ids() END$old$,
       'THEN private.deleted_account_ids() ELSE private.hidden_profile_ids() END'),
      ('private.explore_home_shared()', $old$SELECT coalesce(array_agg(p.user_id), '{}'::uuid[]) AS ids FROM account_preferences p WHERE p.profile_locked$old$,
       $new$SELECT coalesce(array_agg(p.user_id), '{}'::uuid[]) || private.deleted_account_ids() AS ids FROM account_preferences p WHERE p.profile_locked$new$)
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
