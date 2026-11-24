-- Profiles seen by other people (Letterboxd-like public profile) and "Ver como os outros veem".
--
-- 1. The audience predicate. Who may read a log or a list is decided by RLS (logs_read, lists_read
--    in 20261127050000_phase2_diary.sql): the author, or anyone not blocked when it is 'public', or a
--    follower when it is 'followers'. audience_sees_diary(visibility, as_follower) is that rule for a
--    hypothetical reader who is not the author and not blocked; tests/sql/profile-audience.test.ts
--    proves it agrees with RLS for real readers.
--
-- 2. The visitor preview of your own profile. Every function below reads only the caller's own rows
--    (user_id = auth.uid()) and narrows them further, as SECURITY INVOKER, so none can return anything
--    the caller could not already read. The audience is two facts about the imagined visitor:
--      as_follower  the visitor follows you;
--      as_member    the visitor is in one of your clubs.
--    profile_preview_access   whether that visitor finds the profile at all (profiles_read_shared /
--                             profiles_read_social: a club co-member, a follow, or public content) and
--                             the library (readable_library_user_ids: a co-member when the library is
--                             'club_members'); favorites, statuses, backlog and consoles follow it.
--    profile_preview_logs     the caller's logs that visitor may read (SETOF game_logs, so PostgREST
--                             embeds games like a table read).
--    profile_preview_lists    the same for lists (SETOF game_lists; items follow their list).
--    profile_preview_stats    profile_stats(auth.uid()) as that visitor would get it.
--
-- 3. Followers and following of a profile (profile_follows). user_follows stays readable only by the
--    two people of a row. This SECURITY DEFINER function lists them for a reader who may see the
--    profile (can_view_profile), and only the people whose own profile that reader may see (the same
--    rule, evaluated per person); the others are counted in "hidden", never named. Blocked pairs are
--    excluded by can_view_profile's rule, as everywhere else. The counts were already public to the
--    same readers (follow_counts).
--
-- Additive and idempotent: new functions only, no policy or data change.
BEGIN;

CREATE OR REPLACE FUNCTION public.audience_sees_diary(visibility text, as_follower boolean) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = public AS $$
 SELECT visibility = 'public' OR (visibility = 'followers' AND coalesce(as_follower, false));
$$;

CREATE OR REPLACE FUNCTION public.profile_preview_access(as_follower boolean DEFAULT false, as_member boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); profile boolean; library boolean;
BEGIN
 IF me IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 profile := coalesce(as_member, false) OR coalesce(as_follower, false)
   OR EXISTS (SELECT 1 FROM game_logs l WHERE l.user_id = me AND l.visibility = 'public')
   OR EXISTS (SELECT 1 FROM game_lists g WHERE g.owner_id = me AND g.visibility = 'public');
 library := profile AND coalesce(as_member, false)
   AND EXISTS (SELECT 1 FROM account_preferences p WHERE p.user_id = me AND p.library_visibility = 'club_members');
 RETURN jsonb_build_object('profile', profile, 'library', library);
END $$;

CREATE OR REPLACE FUNCTION public.profile_preview_logs(as_follower boolean DEFAULT false) RETURNS SETOF public.game_logs
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT l.* FROM game_logs l
 WHERE l.user_id = auth.uid() AND session_assured() AND audience_sees_diary(l.visibility, as_follower);
$$;

CREATE OR REPLACE FUNCTION public.profile_preview_lists(as_follower boolean DEFAULT false) RETURNS SETOF public.game_lists
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT g.* FROM game_lists g
 WHERE g.owner_id = auth.uid() AND session_assured() AND audience_sees_diary(g.visibility, as_follower);
$$;

-- Same shape and arithmetic as profile_stats; "finished" counts statuses only when the visitor may
-- read the library, plus the logs they may read. Whether you follow the visitor back is unknown, so
-- follows_me is false.
CREATE OR REPLACE FUNCTION public.profile_preview_stats(as_follower boolean DEFAULT false, as_member boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); reach jsonb; library boolean; follower boolean := coalesce(as_follower, false);
 this_year date := date_trunc('year', (now() AT TIME ZONE 'UTC'))::date; result jsonb;
BEGIN
 reach := profile_preview_access(as_follower, as_member);
 IF NOT (reach->>'profile')::boolean THEN RETURN jsonb_build_object('user_id', me, 'visible', false); END IF;
 library := (reach->>'library')::boolean;
 SELECT jsonb_build_object(
  'user_id', me, 'visible', true, 'is_self', false, 'is_following', follower, 'follows_me', false,
  'followers', (SELECT count(*) FROM user_follows f WHERE f.followee_id = me),
  'following', (SELECT count(*) FROM user_follows f WHERE f.follower_id = me),
  'logs', count(*), 'games_logged', count(DISTINCT l.game_id),
  'games_this_year', count(DISTINCT l.game_id) FILTER (WHERE l.played_on >= this_year),
  'reviews', count(*) FILTER (WHERE l.review IS NOT NULL), 'likes', count(*) FILTER (WHERE l.liked),
  'average_rating', round(avg(l.rating), 2),
  'rating_distribution', (SELECT jsonb_object_agg(b.n::text, (SELECT count(*) FROM game_logs r
                            WHERE r.user_id = me AND r.rating = b.n AND audience_sees_diary(r.visibility, follower)))
                          FROM generate_series(1, 10) AS b(n)),
  'finished', (SELECT count(*) FROM (
     SELECT s.game_id FROM game_statuses s WHERE library AND s.user_id = me AND s.status IN ('finished', 'completed')
     UNION SELECT r.game_id FROM game_logs r
     WHERE r.user_id = me AND r.status_after IN ('finished', 'completed') AND audience_sees_diary(r.visibility, follower)) done),
  'lists', (SELECT count(*) FROM game_lists gl WHERE gl.owner_id = me AND audience_sees_diary(gl.visibility, follower)))
 INTO result FROM game_logs l WHERE l.user_id = me AND audience_sees_diary(l.visibility, follower);
 RETURN result;
END $$;

-- direction 'followers' (who follows target_user) or 'following' (whom target_user follows), newest
-- follow first. Null when the caller may not see target_user's profile.
CREATE OR REPLACE FUNCTION public.profile_follows(target_user uuid, direction text DEFAULT 'followers', max_results integer DEFAULT 200)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); size integer := greatest(1, least(coalesce(max_results, 200), 1000));
 shared uuid[]; social uuid[]; blocked uuid[]; mine uuid[]; result jsonb;
BEGIN
 IF me IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF direction NOT IN ('followers', 'following') THEN RAISE EXCEPTION 'Invalid direction' USING ERRCODE = '22023'; END IF;
 IF NOT can_view_profile(target_user) THEN RETURN NULL; END IF;
 -- can_view_profile(person) for every person, with its arrays computed once.
 shared := visible_profile_ids(); social := social_profile_ids(); blocked := private.blocked_pair_ids();
 SELECT coalesce(array_agg(f.followee_id), '{}'::uuid[]) INTO mine FROM user_follows f WHERE f.follower_id = me;
 WITH people AS (
  SELECT CASE WHEN direction = 'followers' THEN f.follower_id ELSE f.followee_id END AS id, f.created_at
  FROM user_follows f
  WHERE (direction = 'followers' AND f.followee_id = target_user) OR (direction = 'following' AND f.follower_id = target_user)
 ), judged AS (
  SELECT p.id, p.created_at, (
    p.id = me OR p.id = ANY (shared)
    OR (NOT (p.id = ANY (blocked)) AND (
         p.id = ANY (social)
         OR EXISTS (SELECT 1 FROM game_logs l WHERE l.user_id = p.id AND l.visibility = 'public')
         OR EXISTS (SELECT 1 FROM game_lists g WHERE g.owner_id = p.id AND g.visibility = 'public')))) AS visible
  FROM people p
 )
 SELECT jsonb_build_object(
  'people', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', j.id, 'name', coalesce(pr.name, 'Membro'), 'avatar_url', pr.avatar_url, 'avatar_crop', pr.avatar_crop, 'bio', pr.bio,
      'is_self', j.id = me, 'i_follow', j.id = ANY (mine)) ORDER BY j.created_at DESC, j.id)
    FROM (SELECT * FROM judged WHERE visible ORDER BY created_at DESC, id LIMIT size) j LEFT JOIN profiles pr ON pr.id = j.id), '[]'::jsonb),
  'total', (SELECT count(*) FROM judged),
  'hidden', (SELECT count(*) FROM judged WHERE NOT visible))
 INTO result;
 RETURN result;
END $$;

DO $$
DECLARE f text;
BEGIN
 FOREACH f IN ARRAY ARRAY['audience_sees_diary(text, boolean)', 'profile_preview_access(boolean, boolean)', 'profile_preview_logs(boolean)',
   'profile_preview_lists(boolean)', 'profile_preview_stats(boolean, boolean)', 'profile_follows(uuid, text, integer)'] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
 END LOOP;
END $$;

COMMIT;
