-- ci: destructive-approved drops the two-argument profile_preview_* functions created by 20261130030000 and re-creates them with one argument, and sets their policies and grants; no data change
BEGIN;

CREATE OR REPLACE FUNCTION public.can_view_profile(target_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT target_user IS NOT NULL AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = target_user);
$$;

CREATE OR REPLACE FUNCTION public.public_profile(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('id', p.id, 'name', p.name, 'avatar_url', p.avatar_url, 'avatar_crop', p.avatar_crop,
   'bio', p.bio, 'created_at', p.created_at,
   'backdrop_game_ids', p.backdrop_game_ids, 'backdrop_tone', p.backdrop_tone,
   'backdrop_framing', p.backdrop_framing, 'backdrop_intensity', p.backdrop_intensity)
 FROM profiles p WHERE p.id = target_user;
$$;

CREATE OR REPLACE FUNCTION public.profile_backdrop_game_ids(owner_id uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT coalesce((SELECT p.backdrop_game_ids FROM profiles p WHERE p.id = owner_id), '{}'::uuid[]);
$$;

GRANT SELECT (id, igdb_id, title, duration_hours, average_rating, release_year, image_url, description, created_at,
  screenshot_urls, trailer_url, genres, platforms, platform_ids, custom_club_id) ON public.games TO anon;
DROP POLICY IF EXISTS games_read_catalog_anon ON public.games;
CREATE POLICY games_read_catalog_anon ON public.games FOR SELECT TO anon USING (custom_club_id IS NULL);

DROP POLICY IF EXISTS favorites_read_profile ON public.favorite_games;
CREATE POLICY favorites_read_profile ON public.favorite_games FOR SELECT TO anon, authenticated USING (
  position IS NOT NULL OR game_id = ANY (public.profile_backdrop_game_ids(user_id)));
GRANT SELECT ON public.favorite_games TO anon;

DROP POLICY IF EXISTS logs_read_anon ON public.game_logs;
CREATE POLICY logs_read_anon ON public.game_logs FOR SELECT TO anon USING (visibility = 'public');
GRANT SELECT ON public.game_logs TO anon;
DROP POLICY IF EXISTS lists_read_anon ON public.game_lists;
CREATE POLICY lists_read_anon ON public.game_lists FOR SELECT TO anon USING (visibility = 'public');
GRANT SELECT ON public.game_lists TO anon;
DROP POLICY IF EXISTS list_items_read_anon ON public.game_list_items;
CREATE POLICY list_items_read_anon ON public.game_list_items FOR SELECT TO anon
  USING (EXISTS (SELECT 1 FROM public.game_lists l WHERE l.id = game_list_items.list_id));
GRANT SELECT ON public.game_list_items TO anon;

DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['favorite_games', 'game_logs', 'game_list_items'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS anon_catalog_only ON public.%I', t);
  EXECUTE format('CREATE POLICY anon_catalog_only ON public.%I AS RESTRICTIVE FOR SELECT TO anon
    USING (EXISTS (SELECT 1 FROM public.games g WHERE g.id = %I.game_id))', t, t);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.follow_counts(target_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT CASE WHEN can_view_profile(target_user) THEN jsonb_build_object(
  'followers', (SELECT count(*) FROM user_follows f WHERE f.followee_id = target_user),
  'following', (SELECT count(*) FROM user_follows f WHERE f.follower_id = target_user)) END;
$$;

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
      'is_self', me IS NOT NULL AND j.id = me, 'i_follow', j.id = ANY (mine)) ORDER BY j.created_at DESC, j.id)
    FROM (SELECT * FROM people ORDER BY created_at DESC, id LIMIT size) j LEFT JOIN profiles pr ON pr.id = j.id), '[]'::jsonb),
  'total', (SELECT count(*) FROM people),
  'hidden', 0)
 INTO result;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.profile_stats(target_user uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); follows jsonb := follow_counts(target_user);
 this_year date := date_trunc('year', (now() AT TIME ZONE 'UTC'))::date; result jsonb; statuses uuid[] := '{}'::uuid[];
BEGIN
 IF me IS NOT NULL THEN
  IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 END IF;
 IF follows IS NULL THEN RETURN jsonb_build_object('user_id', target_user, 'visible', false); END IF;
 IF me IS NOT NULL THEN
  SELECT coalesce(array_agg(s.game_id), '{}'::uuid[]) INTO statuses FROM game_statuses s
  WHERE s.user_id = target_user AND s.status IN ('finished', 'completed');
 END IF;
 SELECT jsonb_build_object(
  'user_id', target_user, 'visible', true, 'is_self', me IS NOT NULL AND target_user = me,
  'is_following', me IS NOT NULL AND EXISTS (SELECT 1 FROM user_follows f WHERE f.follower_id = me AND f.followee_id = target_user),
  'follows_me', me IS NOT NULL AND EXISTS (SELECT 1 FROM user_follows f WHERE f.follower_id = target_user AND f.followee_id = me),
  'followers', follows->'followers', 'following', follows->'following',
  'logs', count(*), 'games_logged', count(DISTINCT l.game_id),
  'games_this_year', count(DISTINCT l.game_id) FILTER (WHERE l.played_on >= this_year),
  'reviews', count(*) FILTER (WHERE l.review IS NOT NULL), 'likes', count(*) FILTER (WHERE l.liked),
  'average_rating', round(avg(l.rating), 2),
  'rating_distribution', (SELECT jsonb_object_agg(b.n::text, (SELECT count(*) FROM game_logs r WHERE r.user_id = target_user AND r.rating = b.n))
                          FROM generate_series(1, 10) AS b(n)),
  'finished', (SELECT count(*) FROM (
     SELECT unnest(statuses) AS game_id
     UNION SELECT r.game_id FROM game_logs r WHERE r.user_id = target_user AND r.status_after IN ('finished', 'completed')) done),
  'lists', (SELECT count(*) FROM game_lists gl WHERE gl.owner_id = target_user))
 INTO result FROM game_logs l WHERE l.user_id = target_user;
 RETURN result;
END $$;

DROP FUNCTION IF EXISTS public.profile_preview_stats(boolean, boolean);
DROP FUNCTION IF EXISTS public.profile_preview_access(boolean, boolean);
DROP FUNCTION IF EXISTS public.profile_preview_favorites(boolean, boolean);

CREATE OR REPLACE FUNCTION public.profile_preview_access(as_follower boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 RETURN jsonb_build_object('profile', true, 'library', false);
END $$;

CREATE OR REPLACE FUNCTION public.is_catalog_game(target_game uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT EXISTS (SELECT 1 FROM games g WHERE g.id = target_game AND g.custom_club_id IS NULL);
$$;

CREATE OR REPLACE FUNCTION public.profile_preview_logs(as_follower boolean DEFAULT false) RETURNS SETOF public.game_logs
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT l.* FROM game_logs l
 WHERE l.user_id = auth.uid() AND session_assured() AND audience_sees_diary(l.visibility, as_follower) AND is_catalog_game(l.game_id);
$$;

CREATE OR REPLACE FUNCTION public.profile_preview_favorites(as_follower boolean DEFAULT false) RETURNS SETOF public.favorite_games
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT f.* FROM favorite_games f
 WHERE f.user_id = auth.uid() AND session_assured() AND is_catalog_game(f.game_id)
   AND (f.position IS NOT NULL OR f.game_id = ANY (profile_backdrop_game_ids(f.user_id)));
$$;

CREATE OR REPLACE FUNCTION public.profile_preview_stats(as_follower boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); follower boolean := coalesce(as_follower, false);
 this_year date := date_trunc('year', (now() AT TIME ZONE 'UTC'))::date; result jsonb;
BEGIN
 IF me IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 SELECT jsonb_build_object(
  'user_id', me, 'visible', true, 'is_self', false, 'is_following', follower, 'follows_me', false,
  'followers', (SELECT count(*) FROM user_follows f WHERE f.followee_id = me),
  'following', (SELECT count(*) FROM user_follows f WHERE f.follower_id = me),
  'logs', count(*), 'games_logged', count(DISTINCT l.game_id),
  'games_this_year', count(DISTINCT l.game_id) FILTER (WHERE l.played_on >= this_year),
  'reviews', count(*) FILTER (WHERE l.review IS NOT NULL), 'likes', count(*) FILTER (WHERE l.liked),
  'average_rating', round(avg(l.rating), 2),
  'rating_distribution', (SELECT jsonb_object_agg(b.n::text, (SELECT count(*) FROM game_logs r
                            WHERE r.user_id = me AND r.rating = b.n AND audience_sees_diary(r.visibility, follower) AND is_catalog_game(r.game_id)))
                          FROM generate_series(1, 10) AS b(n)),
  'finished', (SELECT count(DISTINCT r.game_id) FROM game_logs r
     WHERE r.user_id = me AND r.status_after IN ('finished', 'completed') AND audience_sees_diary(r.visibility, follower)
       AND is_catalog_game(r.game_id)),
  'lists', (SELECT count(*) FROM game_lists gl WHERE gl.owner_id = me AND audience_sees_diary(gl.visibility, follower)))
 INTO result FROM game_logs l WHERE l.user_id = me AND audience_sees_diary(l.visibility, follower) AND is_catalog_game(l.game_id);
 RETURN result;
END $$;

DO $$
DECLARE f text;
BEGIN
 FOREACH f IN ARRAY ARRAY['can_view_profile(uuid)', 'public_profile(uuid)', 'profile_backdrop_game_ids(uuid)', 'follow_counts(uuid)',
   'profile_follows(uuid, text, integer)', 'profile_stats(uuid)', 'audience_sees_diary(text, boolean)', 'is_catalog_game(uuid)'] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC', f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO anon, authenticated, service_role', f);
 END LOOP;
 FOREACH f IN ARRAY ARRAY['profile_preview_access(boolean)', 'profile_preview_favorites(boolean)', 'profile_preview_stats(boolean)'] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
 END LOOP;
END $$;

COMMIT;
