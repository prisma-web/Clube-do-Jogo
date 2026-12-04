-- ci: destructive-approved drops a legacy policy that let any signed-in person read every favourite, re-creates the notification kind check with two more kinds and narrows grants and read policies; the only data change sets the default visibility nobody ever chose
BEGIN;

ALTER TABLE public.account_preferences ADD COLUMN IF NOT EXISTS profile_locked boolean NOT NULL DEFAULT false;
ALTER TABLE public.account_preferences ALTER COLUMN diary_visibility SET DEFAULT 'public';
UPDATE public.account_preferences SET diary_visibility = 'public' WHERE diary_visibility = 'followers';
CREATE INDEX IF NOT EXISTS account_preferences_locked ON public.account_preferences (user_id) WHERE profile_locked;

CREATE TABLE IF NOT EXISTS public.follow_requests (
 requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 target_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (requester_id, target_id),
 CONSTRAINT follow_requests_not_self CHECK (requester_id <> target_id)
);
CREATE INDEX IF NOT EXISTS follow_requests_target ON public.follow_requests (target_id, created_at DESC);
ALTER TABLE public.follow_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.follow_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.follow_requests TO authenticated;
GRANT ALL ON public.follow_requests TO service_role;
CREATE POLICY requests_read_own ON public.follow_requests FOR SELECT TO authenticated
 USING (requester_id = (SELECT auth.uid()) OR target_id = (SELECT auth.uid()));
CREATE POLICY session_assurance ON public.follow_requests AS RESTRICTIVE FOR ALL TO authenticated
 USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()));

ALTER TABLE public.user_notifications DROP CONSTRAINT IF EXISTS user_notifications_kind_check;
ALTER TABLE public.user_notifications ADD CONSTRAINT user_notifications_kind_check CHECK (kind IN (
 'meeting_proposed', 'meeting_created', 'meeting_scheduled', 'meeting_changed', 'meeting_cancelled', 'meeting_rsvp_reminder',
 'meeting_reminder', 'message_reply', 'message_mention', 'message_new', 'cycle_started', 'invite_accepted', 'ranking_leader',
 'vote_threshold', 'follow_request', 'follow_accepted'));

CREATE OR REPLACE FUNCTION private.is_profile_locked(target_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (SELECT 1 FROM account_preferences p WHERE p.user_id = target_user AND p.profile_locked);
$$;

CREATE OR REPLACE FUNCTION private.hidden_profile_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT private.blocked_pair_ids() || coalesce((
  SELECT array_agg(p.user_id) FROM account_preferences p
  WHERE p.profile_locked AND p.user_id IS DISTINCT FROM auth.uid()
    AND NOT (p.user_id = ANY ((SELECT my_followee_ids())::uuid[]))), '{}'::uuid[]);
$$;

CREATE OR REPLACE FUNCTION public.can_view_profile(target_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (SELECT 1 FROM profiles p WHERE p.id = target_user) AND NOT (target_user = ANY (private.hidden_profile_ids()));
$$;

CREATE OR REPLACE FUNCTION private.in_shared_club(person uuid, target_game uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (
  SELECT 1 FROM club_memberships m
  WHERE m.user_id = person AND m.status = 'active' AND m.club_id = ANY ((SELECT my_club_ids())::uuid[])
    AND (EXISTS (SELECT 1 FROM club_cycles c WHERE c.club_id = m.club_id AND c.game_id = target_game)
      OR EXISTS (SELECT 1 FROM votes v WHERE v.club_id = m.club_id AND v.game_id = target_game)));
$$;

DROP POLICY IF EXISTS "Favoritos visiveis para autenticados" ON public.favorite_games;
ALTER POLICY personal_read ON public.favorite_games USING (user_id = (SELECT auth.uid()));

CREATE POLICY profile_access ON public.game_logs AS RESTRICTIVE FOR SELECT TO anon, authenticated
 USING (NOT (user_id = ANY ((SELECT private.hidden_profile_ids())::uuid[])));
CREATE POLICY profile_access ON public.game_statuses AS RESTRICTIVE FOR SELECT TO anon, authenticated
 USING (NOT (user_id = ANY ((SELECT private.hidden_profile_ids())::uuid[])));
CREATE POLICY profile_access ON public.game_lists AS RESTRICTIVE FOR SELECT TO anon, authenticated
 USING (NOT (owner_id = ANY ((SELECT private.hidden_profile_ids())::uuid[])));
CREATE POLICY profile_access ON public.favorite_games AS RESTRICTIVE FOR SELECT TO anon, authenticated
 USING (NOT (user_id = ANY ((SELECT private.hidden_profile_ids())::uuid[])));
CREATE POLICY profile_access ON public.backlogs AS RESTRICTIVE FOR SELECT TO anon, authenticated
 USING (NOT (user_id = ANY ((SELECT private.hidden_profile_ids())::uuid[])));
CREATE POLICY profile_access ON public.completed_games AS RESTRICTIVE FOR SELECT TO anon, authenticated
 USING (NOT (user_id = ANY ((SELECT private.hidden_profile_ids())::uuid[])));
CREATE POLICY profile_access ON public.user_platforms AS RESTRICTIVE FOR SELECT TO anon, authenticated
 USING (NOT (user_id = ANY ((SELECT private.hidden_profile_ids())::uuid[])));
CREATE POLICY profile_access ON public.game_progress AS RESTRICTIVE FOR SELECT TO anon, authenticated
 USING (NOT (user_id = ANY ((SELECT private.hidden_profile_ids())::uuid[])) OR private.in_shared_club(user_id, game_id));

ALTER POLICY logs_read ON public.game_logs USING (user_id = (SELECT auth.uid()) OR visibility = 'public'
 OR (visibility = 'followers' AND user_id = ANY ((SELECT public.my_followee_ids())::uuid[])));
ALTER POLICY lists_read ON public.game_lists USING (owner_id = (SELECT auth.uid()) OR visibility = 'public'
 OR (visibility = 'followers' AND owner_id = ANY ((SELECT public.my_followee_ids())::uuid[])));

REVOKE SELECT (backdrop_game_ids, backdrop_tone, backdrop_framing, backdrop_intensity, backdrop_cuts, favorite_genres)
 ON public.profiles FROM authenticated;

CREATE OR REPLACE FUNCTION public.can_read_library(target_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT target_user = auth.uid() OR (target_user = ANY (readable_library_user_ids()) AND can_view_profile(target_user));
$$;

CREATE OR REPLACE FUNCTION private.goty_circle_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(DISTINCT x.id), '{}'::uuid[]) FROM (
  SELECT m.user_id AS id FROM club_memberships m WHERE m.club_id = ANY (my_club_ids()) AND m.status = 'active'
  UNION ALL
  SELECT unnest(my_followee_ids())) x
 WHERE NOT (x.id = ANY ((SELECT private.hidden_profile_ids())::uuid[]));
$$;

CREATE OR REPLACE FUNCTION public.social_profile_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(array_agg(DISTINCT x.id), '{}'::uuid[]) FROM (
  SELECT f.followee_id AS id FROM user_follows f WHERE f.follower_id = auth.uid()
  UNION ALL
  SELECT f.follower_id FROM user_follows f WHERE f.followee_id = auth.uid()
  UNION ALL
  SELECT r.target_id FROM follow_requests r WHERE r.requester_id = auth.uid()
  UNION ALL
  SELECT r.requester_id FROM follow_requests r WHERE r.target_id = auth.uid()) x
 WHERE session_assured() AND NOT (x.id = ANY (private.blocked_pair_ids()));
$$;

CREATE OR REPLACE FUNCTION private.follow_door(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('profile_locked', private.is_profile_locked(target_user),
  'follow_requested', EXISTS (SELECT 1 FROM follow_requests r WHERE r.requester_id = auth.uid() AND r.target_id = target_user));
$$;

CREATE OR REPLACE FUNCTION public.public_profile(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop, 'bio', p.bio,
   'can_view', shown.id IS NOT NULL, 'created_at', shown.created_at,
   'backdrop_game_ids', shown.backdrop_game_ids, 'backdrop_tone', shown.backdrop_tone,
   'backdrop_framing', shown.backdrop_framing, 'backdrop_intensity', shown.backdrop_intensity,
   'backdrop_cuts', shown.backdrop_cuts, 'favorite_genres', shown.favorite_genres,
   'profile_themes', s.profile_themes, 'profile_theme', CASE WHEN s.profile_themes THEN shown.profile_theme END)
   || private.follow_door(p.id)
 FROM profiles p CROSS JOIN platform_settings s
 LEFT JOIN profiles shown ON shown.id = p.id AND can_view_profile(p.id)
 WHERE p.id = target_user;
$$;

CREATE OR REPLACE FUNCTION public.profile_backdrop_game_ids(owner_id uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce((SELECT p.backdrop_game_ids FROM profiles p WHERE p.id = owner_id AND can_view_profile(p.id)), '{}'::uuid[]);
$$;

CREATE OR REPLACE FUNCTION public.follow_counts(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object(
  'followers', (SELECT count(*) FROM user_follows f WHERE f.followee_id = target_user),
  'following', (SELECT count(*) FROM user_follows f WHERE f.follower_id = target_user))
 FROM profiles p WHERE p.id = target_user;
$$;

CREATE OR REPLACE FUNCTION public.audience_sees_diary(visibility text, as_follower boolean) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
 SELECT CASE WHEN as_follower THEN visibility IN ('public', 'followers')
  ELSE visibility = 'public' AND NOT private.is_profile_locked(auth.uid()) END;
$$;

CREATE OR REPLACE FUNCTION public.profile_preview_favorites(as_follower boolean DEFAULT false) RETURNS SETOF public.favorite_games
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT f.* FROM favorite_games f
 WHERE f.user_id = auth.uid() AND session_assured() AND audience_sees_diary('public', as_follower) AND is_catalog_game(f.game_id)
   AND (f.position IS NOT NULL OR NOT f.hidden OR f.game_id = ANY (profile_backdrop_game_ids(f.user_id)));
$$;

CREATE OR REPLACE FUNCTION public.profile_preview_access(as_follower boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 RETURN jsonb_build_object('profile', audience_sees_diary('public', as_follower), 'library', false);
END $$;

CREATE OR REPLACE FUNCTION public.profile_follows(target_user uuid, direction text DEFAULT 'followers', max_results integer DEFAULT 200)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); size integer := greatest(1, least(coalesce(max_results, 200), 1000)); mine uuid[]; result jsonb;
BEGIN
 IF direction NOT IN ('followers', 'following') THEN RAISE EXCEPTION 'Invalid direction' USING ERRCODE = '22023'; END IF;
 IF me IS NOT NULL THEN
  IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 END IF;
 IF NOT can_view_profile(target_user) THEN RETURN NULL; END IF;
 SELECT coalesce(array_agg(f.followee_id), '{}'::uuid[]) INTO mine FROM user_follows f WHERE me IS NOT NULL AND f.follower_id = me;
 WITH people AS (
  SELECT CASE WHEN direction = 'followers' THEN f.follower_id ELSE f.followee_id END AS id, f.created_at
  FROM user_follows f
  WHERE (direction = 'followers' AND f.followee_id = target_user) OR (direction = 'following' AND f.follower_id = target_user)
 )
 SELECT jsonb_build_object(
  'people', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', j.id, 'name', coalesce(pr.name, 'Membro'), 'avatar_url', pr.avatar_url, 'avatar_crop', pr.avatar_crop, 'bio', pr.bio,
      'is_self', me IS NOT NULL AND j.id = me, 'i_follow', j.id = ANY (mine)) || private.follow_door(j.id) ORDER BY j.created_at DESC, j.id)
    FROM (SELECT * FROM people ORDER BY created_at DESC, id LIMIT size) j LEFT JOIN profiles pr ON pr.id = j.id), '[]'::jsonb),
  'total', (SELECT count(*) FROM people),
  'hidden', 0)
 INTO result;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION private.listed_people(search text DEFAULT NULL)
RETURNS TABLE (id uuid, name text, bio text, avatar_url text, avatar_crop jsonb, is_self boolean, i_follow boolean, follows_me boolean,
  is_friend boolean, last_public_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 WITH me AS MATERIALIZED (SELECT auth.uid() AS uid, private.friend_ids() AS friends, private.blocked_pair_ids() AS blocked, private.hidden_profile_ids() AS hidden,
   coalesce((SELECT array_agg(f.followee_id) FROM user_follows f WHERE f.follower_id = auth.uid()), '{}') AS followees,
   coalesce((SELECT array_agg(f.follower_id) FROM user_follows f WHERE f.followee_id = auth.uid()), '{}') AS followers),
 people AS (
  SELECT p.id, p.name, p.bio, p.avatar_url, p.avatar_crop, p.id IS NOT DISTINCT FROM me.uid AS is_self, p.id = ANY (me.followees) AS i_follow,
   p.id = ANY (me.followers) AS follows_me, p.id = ANY (me.friends) AS is_friend,
   CASE WHEN NOT (p.id = ANY (me.hidden)) THEN activity.at END AS last_public_at
  FROM me, profiles p CROSS JOIN LATERAL private.last_public_activity(p.id) activity
  WHERE NOT (p.id = ANY (me.blocked)) AND private.matches_search(p.name, search))
 SELECT * FROM people p WHERE p.last_public_at IS NOT NULL OR p.is_self OR p.is_friend OR p.i_follow OR p.follows_me
  OR (btrim(coalesce(search, '')) <> '' AND private.is_profile_locked(p.id));
$$;

CREATE OR REPLACE FUNCTION private.suggested_people(page_offset integer, page_size integer)
RETURNS TABLE (id uuid, name text, bio text, avatar_url text, avatar_crop jsonb, follows_me boolean, reason jsonb, place bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET plan_cache_mode = force_custom_plan AS $$
#variable_conflict use_column
DECLARE me uuid := auth.uid(); today date := (now() AT TIME ZONE 'America/Fortaleza')::date;
 my_clubs uuid[] := my_club_ids(); my_followees uuid[] := my_followee_ids(); skipped uuid[] := private.blocked_pair_ids() || my_followees || me;
 hidden_people uuid[] := private.hidden_profile_ids(); known uuid[] := hidden_people || my_followees || me;
BEGIN
 IF me IS NULL THEN RETURN; END IF;
 RETURN QUERY
 WITH clubs_of_mine AS MATERIALIZED (
  SELECT c.id, c.name, (SELECT count(*) FROM club_memberships m WHERE m.club_id = c.id AND m.status = 'active') AS members
  FROM clubs c WHERE c.id = ANY (my_clubs)),
 guides AS MATERIALIZED (
  SELECT g.id, coalesce(p.name, 'Membro') AS name, 1 / ln((SELECT count(*) FROM user_follows f WHERE f.follower_id = g.id) + 2::float8) AS weight
  FROM (SELECT f.followee_id AS id FROM user_follows f WHERE f.follower_id = me AND f.followee_id = ANY (my_followees)
        ORDER BY f.created_at DESC LIMIT 150) g LEFT JOIN profiles p ON p.id = g.id),
 linked AS MATERIALIZED (
  SELECT l.id, bool_or(l.follower) AS follows_me, coalesce(max(l.club_weight), 0) AS club_weight, max(l.club) AS club,
   coalesce(max(l.guide_weight), 0) AS guide_weight, max(l.guide) AS guide, max(l.guides) AS guides
  FROM (
   SELECT f.follower_id AS id, true AS follower, NULL::float8 AS club_weight, NULL AS club, NULL::float8 AS guide_weight, NULL AS guide, NULL::bigint AS guides
   FROM user_follows f WHERE f.followee_id = me
   UNION ALL
   SELECT m.user_id, false, sum(2 / ln(c.members + 2::float8)), (array_agg(c.name ORDER BY c.members, c.id))[1], NULL, NULL, NULL
   FROM clubs_of_mine c JOIN club_memberships m ON m.club_id = c.id AND m.status = 'active' GROUP BY m.user_id
   UNION ALL
   SELECT f.followee_id, false, NULL, NULL, least(1, sum(g.weight)), (array_agg(g.name ORDER BY g.weight DESC, g.id))[1], count(*)
   FROM guides g JOIN user_follows f ON f.follower_id = g.id GROUP BY f.followee_id) l
  WHERE NOT (l.id = ANY (skipped)) GROUP BY l.id),
 strangers AS (
  SELECT r.id FROM (
   (SELECT l.user_id AS id, l.created_at FROM game_logs l WHERE l.visibility = 'public' AND NOT (l.user_id = ANY (known))
    ORDER BY l.created_at DESC LIMIT 3000)
   UNION ALL
   (SELECT gl.owner_id, gl.updated_at FROM game_lists gl WHERE gl.visibility = 'public' AND NOT (gl.owner_id = ANY (known))
    ORDER BY gl.updated_at DESC LIMIT 500)) r
  WHERE NOT EXISTS (SELECT 1 FROM linked WHERE linked.id = r.id)
  GROUP BY r.id ORDER BY max(r.created_at) DESC, r.id LIMIT 100),
 pool AS MATERIALIZED (
  SELECT c.*, 0.75 + 0.5 * (hashtextextended(concat(me, c.id, today), 0) & 1023) / 1023.0::float8 AS jitter FROM (
   (SELECT true AS related, l.* FROM linked l ORDER BY l.follows_me DESC, l.club_weight + l.guide_weight DESC, l.id LIMIT 200)
   UNION ALL
   SELECT false, s.id, false, 0, NULL, 0, NULL, NULL FROM strangers s) c),
 tastes AS MATERIALIZED (
  SELECT f.user_id AS id, count(*) AS games, (array_agg(g.title ORDER BY mine.position NULLS LAST, g.title, g.id))[1] AS title
  FROM favorite_games mine JOIN games g ON g.id = mine.game_id AND g.custom_club_id IS NULL
  JOIN favorite_games f ON f.game_id = mine.game_id AND (f.position IS NOT NULL OR NOT f.hidden)
  WHERE mine.user_id = me AND (mine.position IS NOT NULL OR NOT mine.hidden) AND f.user_id = ANY (ARRAY(SELECT pool.id FROM pool))
   AND NOT (f.user_id = ANY (hidden_people))
  GROUP BY f.user_id),
 ranked AS (
  SELECT c.id, c.follows_me,
   CASE WHEN c.follows_me THEN jsonb_build_object('kind', 'follows_me')
    WHEN c.club IS NOT NULL AND c.club_weight >= c.guide_weight THEN jsonb_build_object('kind', 'club', 'name', c.club)
    WHEN c.guide IS NOT NULL THEN jsonb_build_object('kind', 'followed_by', 'name', c.guide, 'others', c.guides - 1)
    WHEN t.title IS NOT NULL THEN jsonb_build_object('kind', 'favorite', 'title', t.title) END AS reason,
   row_number() OVER (ORDER BY c.related DESC, c.jitter * (
     CASE WHEN c.follows_me THEN 2 ELSE 0 END + c.club_weight + c.guide_weight + least(0.3, 0.1 * coalesce(t.games, 0))
     + coalesce(6.0 / (30 + greatest(0, today - activity.at::date)), 0)) DESC, c.id) AS place
  FROM pool c CROSS JOIN LATERAL (
    SELECT CASE WHEN NOT (c.id = ANY (hidden_people)) THEN a.at END AS at FROM private.last_public_activity(c.id) a) activity LEFT JOIN tastes t ON t.id = c.id
  WHERE activity.at IS NOT NULL OR c.follows_me OR c.club IS NOT NULL)
 SELECT p.id, p.name, p.bio, p.avatar_url, p.avatar_crop, r.follows_me, r.reason, r.place
 FROM ranked r JOIN profiles p ON p.id = r.id ORDER BY r.place LIMIT page_size OFFSET page_offset;
END $$;

CREATE OR REPLACE FUNCTION public.search_people(search text DEFAULT NULL, sort text DEFAULT 'active', page_offset integer DEFAULT 0, page_size integer DEFAULT 24)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE size integer := greatest(1, least(coalesce(page_size, 24), 40)); start integer := greatest(0, coalesce(page_offset, 0));
 typed boolean := btrim(coalesce(search, '')) <> ''; personal boolean := sort = 'suggested' AND NOT typed AND auth.uid() IS NOT NULL; items jsonb;
BEGIN
 PERFORM private.assure_reader();
 IF sort NOT IN ('active', 'name', 'suggested') THEN RAISE EXCEPTION 'Invalid sort' USING ERRCODE = '22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.name, 'Membro'), 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop,
   'bio', p.bio, 'is_self', p.is_self, 'i_follow', p.i_follow, 'follows_me', p.follows_me, 'reason', p.reason,
   'favorites', (SELECT coalesce(jsonb_agg(jsonb_build_object('game_id', f.game_id, 'title', f.title, 'image_url', f.image_url) ORDER BY f.place), '[]'::jsonb)
     FROM (SELECT f.game_id, g.title, g.image_url, row_number() OVER (ORDER BY f.position NULLS LAST, f.created_at DESC) AS place
       FROM favorite_games f JOIN games g ON g.id = f.game_id AND g.custom_club_id IS NULL
       WHERE f.user_id = p.id AND (f.position IS NOT NULL OR NOT f.hidden)
       ORDER BY place LIMIT 4) f)) || private.follow_door(p.id) ORDER BY p.place), '[]'::jsonb) INTO items
 FROM (
  SELECT found.*, row_number() OVER () AS place FROM (
   SELECT x.id, x.name, x.bio, x.avatar_url, x.avatar_crop, x.is_self, x.i_follow, x.follows_me, NULL::jsonb AS reason
   FROM private.listed_people(search) x
   WHERE NOT personal AND (typed OR NOT x.is_self) AND (sort <> 'suggested' OR NOT (x.is_self OR x.i_follow))
   ORDER BY CASE WHEN typed THEN private.search_key(x.name) NOT LIKE private.search_key(search) || '%' END,
    CASE WHEN sort = 'suggested' THEN x.follows_me::int + x.is_friend::int END DESC,
    CASE WHEN sort <> 'name' THEN x.last_public_at END DESC NULLS LAST,
    private.search_key(x.name), x.id
   LIMIT size + 1 OFFSET start) found
  UNION ALL
  SELECT s.id, s.name, s.bio, s.avatar_url, s.avatar_crop, false, false, s.follows_me, s.reason, s.place
  FROM private.suggested_people(start, size + 1) s WHERE personal) p;
 RETURN jsonb_build_object('items', items - size, 'has_more', jsonb_array_length(items) > size);
END $$;

CREATE OR REPLACE FUNCTION public.unfollow_on_block() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 DELETE FROM user_follows f
 WHERE (f.follower_id = NEW.user_id AND f.followee_id = NEW.blocked_user_id)
    OR (f.follower_id = NEW.blocked_user_id AND f.followee_id = NEW.user_id);
 DELETE FROM follow_requests r
 WHERE (r.requester_id = NEW.user_id AND r.target_id = NEW.blocked_user_id)
    OR (r.requester_id = NEW.blocked_user_id AND r.target_id = NEW.user_id);
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.follow_user(target_user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); locked boolean;
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF target_user IS NULL OR target_user = me THEN
  RAISE EXCEPTION 'follow_invalid' USING ERRCODE = 'P0001', HINT = 'Não é possível seguir a própria conta.';
 END IF;
 IF NOT consume_request_limit('social') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas ações em pouco tempo. Aguarde um minuto.';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = target_user) OR target_user = ANY (private.blocked_pair_ids()) THEN
  RAISE EXCEPTION 'follow_not_allowed' USING ERRCODE = 'P0001', HINT = 'Este perfil não está disponível.';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('user_follows:' || me::text, 0));
 IF EXISTS (SELECT 1 FROM user_follows f WHERE f.follower_id = me AND f.followee_id = target_user) THEN RETURN true; END IF;
 IF (SELECT count(*) FROM user_follows f WHERE f.follower_id = me)
    + (SELECT count(*) FROM follow_requests r WHERE r.requester_id = me AND r.target_id <> target_user) >= 1000 THEN
  RAISE EXCEPTION 'follow_limit_reached' USING ERRCODE = 'P0001', HINT = 'Limite de 1.000 pessoas seguidas.';
 END IF;
 SELECT p.profile_locked INTO locked FROM account_preferences p WHERE p.user_id = target_user FOR SHARE;
 IF locked THEN
  INSERT INTO follow_requests (requester_id, target_id) VALUES (me, target_user) ON CONFLICT DO NOTHING;
  IF FOUND THEN
   PERFORM notify_users(ARRAY[target_user], NULL, 'follow_request', me,
    jsonb_build_object('actor_name', (SELECT p.name FROM profiles p WHERE p.id = me)), '/perfil/' || me, target_dedupe => 'follow_request:' || me);
  END IF;
  RETURN false;
 END IF;
 INSERT INTO user_follows (follower_id, followee_id) VALUES (me, target_user) ON CONFLICT DO NOTHING;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.unfollow_user(target_user uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 DELETE FROM user_follows f WHERE f.follower_id = auth.uid() AND f.followee_id = target_user;
 DELETE FROM follow_requests r WHERE r.requester_id = auth.uid() AND r.target_id = target_user;
 RETURN false;
END $$;

CREATE OR REPLACE FUNCTION private.accept_follow_requests(owner_id uuid, requester uuid DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE accepted uuid[];
BEGIN
 WITH answered AS (
  DELETE FROM follow_requests r WHERE r.target_id = owner_id AND (requester IS NULL OR r.requester_id = requester) RETURNING r.requester_id)
 SELECT array_agg(a.requester_id) INTO accepted FROM answered a;
 IF accepted IS NULL THEN RETURN 0; END IF;
 INSERT INTO user_follows (follower_id, followee_id) SELECT unnest(accepted), owner_id ON CONFLICT DO NOTHING;
 PERFORM notify_users(accepted, NULL, 'follow_accepted', owner_id,
  jsonb_build_object('actor_name', (SELECT p.name FROM profiles p WHERE p.id = owner_id)), '/perfil/' || owner_id, target_dedupe => 'follow_accepted:' || owner_id);
 RETURN cardinality(accepted);
END $$;

CREATE OR REPLACE FUNCTION public.accept_requests_on_unlock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 PERFORM private.accept_follow_requests(NEW.user_id);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS accept_requests_on_unlock ON public.account_preferences;
CREATE TRIGGER accept_requests_on_unlock AFTER UPDATE OF profile_locked ON public.account_preferences
 FOR EACH ROW WHEN (OLD.profile_locked AND NOT NEW.profile_locked) EXECUTE FUNCTION public.accept_requests_on_unlock();

CREATE OR REPLACE FUNCTION public.forget_request_notification() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 DELETE FROM user_notifications n WHERE n.user_id = OLD.target_id AND n.dedupe_key = 'follow_request:' || OLD.requester_id;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS forget_request_notification ON public.follow_requests;
CREATE TRIGGER forget_request_notification AFTER DELETE ON public.follow_requests
 FOR EACH ROW EXECUTE FUNCTION public.forget_request_notification();

CREATE OR REPLACE FUNCTION public.answer_follow_request(requester uuid, accept boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF requester IS NULL THEN RETURN false; END IF;
 IF accept THEN RETURN private.accept_follow_requests(auth.uid(), requester) > 0; END IF;
 DELETE FROM follow_requests r WHERE r.requester_id = requester AND r.target_id = auth.uid();
 RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION public.my_follow_requests() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce(jsonb_agg(private.person_card(r.requester_id) || jsonb_build_object(
   'bio', (SELECT p.bio FROM profiles p WHERE p.id = r.requester_id), 'created_at', r.created_at) ORDER BY r.created_at DESC, r.requester_id), '[]'::jsonb)
 FROM (SELECT * FROM follow_requests r WHERE r.target_id = auth.uid() AND session_assured() ORDER BY r.created_at DESC LIMIT 200) r;
$$;

REVOKE ALL ON FUNCTION private.is_profile_locked(uuid), private.hidden_profile_ids(), private.in_shared_club(uuid, uuid), private.follow_door(uuid),
 private.accept_follow_requests(uuid, uuid), public.accept_requests_on_unlock(), public.forget_request_notification(),
 public.answer_follow_request(uuid, boolean), public.my_follow_requests() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_profile_locked(uuid), private.hidden_profile_ids(), private.in_shared_club(uuid, uuid), private.follow_door(uuid)
 TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.answer_follow_request(uuid, boolean), public.my_follow_requests() TO authenticated, service_role;

COMMIT;
