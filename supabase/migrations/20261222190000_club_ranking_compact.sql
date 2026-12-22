BEGIN;

CREATE OR REPLACE FUNCTION public.club_ranking_compact(target_club uuid, vote_month text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
 me uuid := auth.uid();
 target_month text := club_ranking_compact.vote_month;
 voting_key text;
 privacy text;
 readable uuid[];
 library uuid[];
 result json;
BEGIN
 IF me IS NULL THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
 END IF;
 IF target_club IS NULL OR target_month IS NULL OR target_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
  RAISE EXCEPTION 'Invalid ranking month' USING ERRCODE = '22023';
 END IF;
 IF club_role(target_club) IS NULL THEN
  RETURN json_build_object('mode', 'snapshot', 'privacy', 'open', 'me', NULL, 'people', '[]'::json, 'items', '[]'::json);
 END IF;
 voting_key := to_char(to_date(target_month || '-01', 'YYYY-MM-DD') - interval '1 month', 'YYYY-MM');
 privacy := private.club_vote_state(target_club, target_month);
 readable := visible_profile_ids();

 IF privacy = 'hidden' OR EXISTS (SELECT 1 FROM club_cycles c WHERE c.club_id = target_club AND c.month = voting_key AND c.status = 'active') THEN
  library := readable_library_user_ids();
  WITH tally AS (
   SELECT t.game_id, t.added_at, t.would_play, t.neutral, t.would_not_play
   FROM private.club_vote_tallies t
   WHERE t.club_id = target_club AND t.vote_month = target_month AND t.would_play + t.neutral + t.would_not_play > 0
  ), cast_votes AS MATERIALIZED (
   SELECT v.id, v.game_id, v.user_id, v.choice, v.reason, v.reason_text, v.created_at
   FROM votes v
   WHERE v.club_id = target_club AND v.vote_month = target_month AND v.choice IN ('would_play', 'neutral', 'would_not_play')
     AND (privacy <> 'hidden' OR v.user_id = me)
  ), people AS MATERIALIZED (
   SELECT u.id, (row_number() OVER (ORDER BY u.id) - 1)::int AS n
   FROM (SELECT DISTINCT cast_votes.user_id AS id FROM cast_votes) u
  ), choices AS (
   SELECT v.game_id,
    json_agg(pe.n ORDER BY v.created_at, v.id) FILTER (WHERE v.choice = 'would_play') AS would_play,
    json_agg(pe.n ORDER BY v.created_at, v.id) FILTER (WHERE v.choice = 'neutral') AS neutral,
    json_agg(CASE WHEN v.reason IS NULL AND v.reason_text IS NULL THEN to_json(pe.n) ELSE json_build_array(pe.n, v.reason, v.reason_text) END
     ORDER BY v.created_at, v.id) FILTER (WHERE v.choice = 'would_not_play') AS would_not_play
   FROM cast_votes v JOIN people pe ON pe.id = v.user_id
   GROUP BY v.game_id
  ), completions AS (
   SELECT p.game_id, count(*) AS n, bool_or(p.user_id = me) AS by_me
   FROM game_progress p
   JOIN club_memberships m ON m.club_id = target_club AND m.status = 'active' AND m.user_id = p.user_id
   WHERE p.status = 'finished' AND p.game_id IN (SELECT tally.game_id FROM tally)
     AND (p.user_id = me OR p.user_id = ANY (library))
   GROUP BY p.game_id
  )
  SELECT json_build_object('mode', 'live', 'privacy', privacy,
   'me', (SELECT pe.n FROM people pe WHERE pe.id = me),
   'people', (SELECT coalesce(json_agg(CASE WHEN pr.id IS NULL OR NOT (pr.id = ANY (readable)) THEN json_build_object('id', pe.id, 'name', 'Membro', 'avatar_url', NULL)
      ELSE json_build_object('id', pr.id, 'name', pr.name, 'avatar_url', pr.avatar_url, 'avatar_crop', pr.avatar_crop) END ORDER BY pe.n), '[]'::json)
     FROM people pe LEFT JOIN profiles pr ON pr.id = pe.id),
   'items', coalesce(json_agg(json_build_object(
    'game', json_build_object('id', g.id, 'igdb_id', g.igdb_id, 'title', g.title, 'duration_hours', g.duration_hours,
      'average_rating', g.average_rating, 'release_year', g.release_year, 'image_url', g.image_url, 'genres', g.genres,
      'platforms', g.platforms, 'platform_ids', g.platform_ids),
    'added_at', t.added_at,
    'counts', CASE WHEN privacy <> 'hidden' THEN json_build_array(t.would_play, t.neutral, t.would_not_play) END,
    'would_play', c.would_play,
    'neutral', c.neutral,
    'would_not_play', c.would_not_play,
    'completed_count', coalesce(d.n, 0),
    'completed_by_me', coalesce(d.by_me, false),
    'in_backlog', EXISTS (SELECT 1 FROM backlogs b WHERE b.user_id = me AND b.game_id = g.id)
   ) ORDER BY g.title, g.id), '[]'::json))
  INTO result
  FROM tally t
  JOIN games g ON g.id = t.game_id
  LEFT JOIN choices c ON c.game_id = t.game_id
  LEFT JOIN completions d ON d.game_id = t.game_id;
 ELSE
  WITH snaps AS MATERIALIZED (
   SELECT s.* FROM ranking_snapshots s WHERE s.club_id = target_club AND s.voting_month = voting_key
  ), listed AS MATERIALIZED (
   SELECT s.game_id, k.list, o.id, o.n
   FROM snaps s
   CROSS JOIN LATERAL (VALUES ('would_play', s.would_play_user_ids), ('neutral', s.neutral_user_ids),
     ('would_not_play', s.would_not_play_user_ids), ('voters', s.voter_ids)) k(list, ids)
   CROSS JOIN LATERAL unnest(k.ids) WITH ORDINALITY o(id, n)
  ), people AS MATERIALIZED (
   SELECT u.id, (row_number() OVER (ORDER BY u.id) - 1)::int AS n
   FROM (SELECT DISTINCT listed.id FROM listed) u
  ), choices AS (
   SELECT l.game_id,
    json_agg(pe.n ORDER BY l.n) FILTER (WHERE l.list = 'would_play') AS would_play,
    json_agg(pe.n ORDER BY l.n) FILTER (WHERE l.list = 'neutral') AS neutral,
    json_agg(pe.n ORDER BY l.n) FILTER (WHERE l.list = 'would_not_play') AS would_not_play,
    json_agg(pe.n ORDER BY l.n) FILTER (WHERE l.list = 'voters') AS voters
   FROM listed l JOIN people pe ON pe.id = l.id
   GROUP BY l.game_id
  )
  SELECT json_build_object('mode', 'snapshot', 'privacy', 'open',
   'me', (SELECT pe.n FROM people pe WHERE pe.id = me),
   'people', (SELECT coalesce(json_agg(CASE WHEN pr.id IS NULL OR NOT (pr.id = ANY (readable)) THEN json_build_object('id', pe.id, 'name', 'Membro', 'avatar_url', NULL)
      ELSE json_build_object('id', pr.id, 'name', pr.name, 'avatar_url', pr.avatar_url, 'avatar_crop', pr.avatar_crop) END ORDER BY pe.n), '[]'::json)
     FROM people pe LEFT JOIN profiles pr ON pr.id = pe.id),
   'items', coalesce(json_agg(json_build_object(
    'game', json_build_object('id', g.id, 'igdb_id', g.igdb_id, 'title', g.title, 'duration_hours', g.duration_hours,
      'average_rating', g.average_rating, 'release_year', g.release_year, 'image_url', g.image_url, 'genres', g.genres,
      'platforms', g.platforms, 'platform_ids', g.platform_ids),
    'added_at', s.finalized_at,
    'counts', json_build_array(s.would_play_count, s.neutral_count, s.would_not_play_count),
    'would_play', c.would_play,
    'neutral', c.neutral,
    'would_not_play', c.would_not_play,
    'voters', c.voters,
    'vote_count', s.vote_count,
    'completed_count', s.completed_count,
    'completed_by_me', me = ANY (s.completed_user_ids),
    'playtime_points', s.playtime_points,
    'rating_multiplier', s.rating_multiplier,
    'legacy_total_points', coalesce(s.legacy_total_points, s.total_points),
    'in_backlog', EXISTS (SELECT 1 FROM backlogs b WHERE b.user_id = me AND b.game_id = s.game_id)
   ) ORDER BY s.position, g.title), '[]'::json))
  INTO result
  FROM snaps s
  JOIN games g ON g.id = s.game_id
  LEFT JOIN choices c ON c.game_id = s.game_id;
 END IF;

 RETURN result;
END $function$;
REVOKE ALL ON FUNCTION public.club_ranking_compact(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_ranking_compact(uuid, text) TO authenticated, service_role;

COMMIT;
