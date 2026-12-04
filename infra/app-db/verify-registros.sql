WITH logs AS (
 SELECT l.*, coalesce((to_jsonb(l)->>'implied')::boolean, false) AS created_by_migration FROM public.game_logs l
 WHERE l.status_after IS DISTINCT FROM 'want' OR l.rating IS NOT NULL OR l.review IS NOT NULL OR l.liked OR l.platform IS NOT NULL
), latest AS (
 SELECT DISTINCT ON (user_id, game_id) user_id, game_id, status_after FROM logs WHERE status_after IS NOT NULL
 ORDER BY user_id, game_id, status_after IN ('playing', 'paused') DESC, played_on DESC, created_at DESC, id
)
SELECT 'same before and after' AS expected, 'people' AS what, count(*)::text AS value FROM public.profiles
UNION ALL SELECT 'same before and after', 'statuses: ' || status, count(*)::text FROM public.game_statuses GROUP BY status
UNION ALL SELECT 'same before and after', 'logs', count(*)::text FROM logs WHERE NOT created_by_migration
UNION ALL SELECT 'same before and after', 'logs: ratings, reviews, likes', concat_ws(', ', count(rating), count(review), count(*) FILTER (WHERE liked)) FROM logs WHERE NOT created_by_migration
UNION ALL SELECT 'same before and after', 'logs: content', md5(string_agg(concat_ws('|', id, user_id, game_id, played_on, rating, rating_details, liked, review, spoiler, platform, replay, visibility, created_at), E'\n' ORDER BY id)) FROM logs WHERE NOT created_by_migration
UNION ALL SELECT 'same before and after', 'club progress', concat_ws(', ', count(*), count(rating), sum(rating), md5(string_agg(to_jsonb(p)::text, E'\n' ORDER BY id))) FROM public.game_progress p
UNION ALL SELECT 'same before and after', 'closed months', concat_ws(', ', count(*), count(rating), sum(rating)) FROM public.cycle_progress_snapshots
UNION ALL SELECT 'same before and after', 'favourites', count(*)::text FROM public.favorite_games
UNION ALL SELECT 'same before and after', 'want to play (backlog)', count(*)::text FROM public.backlogs
UNION ALL SELECT 'same before and after', 'notifications', count(*)::text FROM public.user_notifications
UNION ALL SELECT '0 after', 'statuses without a registro', count(*)::text FROM public.game_statuses s LEFT JOIN latest l USING (user_id, game_id)
 WHERE s.status <> 'want' AND l.status_after IS NULL
UNION ALL SELECT '0 after', 'statuses that differ from the latest registro', count(*)::text FROM public.game_statuses s JOIN latest l USING (user_id, game_id)
 WHERE s.status <> 'want' AND l.status_after <> s.status
UNION ALL SELECT '0 after', 'registros created by the migration that someone else can read', count(*)::text FROM logs WHERE created_by_migration AND visibility <> 'private'
UNION ALL SELECT '0 before', 'registros created by the migration', count(*)::text FROM logs WHERE created_by_migration
ORDER BY 1 DESC, 2;
