BEGIN;

CREATE OR REPLACE FUNCTION public.profile_stats(target_user uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); follows jsonb := follow_counts(target_user);
 this_year date := date_trunc('year', (now() AT TIME ZONE 'UTC'))::date; result jsonb; statuses uuid[] := '{}'::uuid[];
 is_following boolean := false; follows_me boolean := false;
BEGIN
 IF me IS NOT NULL THEN
  IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 END IF;
 IF follows IS NULL THEN RETURN jsonb_build_object('user_id', target_user, 'visible', false); END IF;
 IF me IS NOT NULL THEN
  SELECT coalesce(array_agg(s.game_id), '{}'::uuid[]) INTO statuses FROM game_statuses s
  WHERE s.user_id = target_user AND s.status IN ('finished', 'completed');
  is_following := EXISTS (SELECT 1 FROM user_follows f WHERE f.follower_id = me AND f.followee_id = target_user);
  follows_me := EXISTS (SELECT 1 FROM user_follows f WHERE f.follower_id = target_user AND f.followee_id = me);
 END IF;
 SELECT jsonb_build_object(
  'user_id', target_user, 'visible', true, 'is_self', me IS NOT NULL AND target_user = me,
  'is_following', is_following,
  'follows_me', follows_me,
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

COMMIT;
