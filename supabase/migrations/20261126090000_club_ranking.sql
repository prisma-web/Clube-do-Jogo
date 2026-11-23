-- club_ranking: everything the ranking screen needs in one round trip.
--
-- apps/web/src/lib/data.ts fetchRankingData used to issue 6 PostgREST requests in two
-- sequential waves for an open cycle (votes + memberships, then games, completions, backlog,
-- profiles) and 3 for a closed one (snapshots, then profiles + backlog). This function returns
-- the same data as one jsonb document. The web keeps the multi-query path as a fallback when
-- PostgREST does not know this function yet (PGRST202), so deploy order does not matter.
--
-- SECURITY INVOKER, on purpose: every read goes through the same RLS the multi-query path
-- used (votes/snapshots/club_cycles by club membership, game_progress by library visibility,
-- profiles by shared clubs, backlogs own only). No authorization is duplicated here, a
-- non-member gets an empty ranking exactly as before, and a future policy change applies to
-- both paths at once. The RLS helpers are wrapped in (SELECT ...) in the policies, so they are
-- evaluated once per statement, not per row.
--
-- vote_month is the month the votes choose a game for (votes.vote_month), i.e. the cycle month
-- shown in the UI plus one. While that cycle (vote_month - 1) is the club's active cycle the
-- ranking is computed live from votes; otherwise it comes from ranking_snapshots, frozen when
-- the cycle closed (same rule as the app's isHistorical: month <> active cycle month).
--
-- Result: {"mode": "live" | "snapshot", "items": [...]}, items ordered by points. Each item has
-- the card columns of the game, the participants per choice (profile id/name/avatar_url/
-- avatar_crop, plus reason/reasonText for live votes), the members of this club who finished
-- the game, the caller's choice/reason, whether the game is in the caller's backlog, and
-- points = would_play - would_not_play (the "preference" formula). Snapshot items also carry
-- the frozen legacy fields (vote_count, voters, playtime_points, rating_multiplier,
-- legacy_total_points). People whose profile the caller cannot read appear as
-- {"id", "name": "Membro", "avatar_url": null}, as in the client.
BEGIN;

CREATE OR REPLACE FUNCTION public.club_ranking(target_club uuid, vote_month text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
 me uuid := auth.uid();
 target_month text := club_ranking.vote_month;
 voting_key text;
 result jsonb;
BEGIN
 IF me IS NULL THEN
  RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
 END IF;
 IF target_club IS NULL OR target_month IS NULL OR target_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
  RAISE EXCEPTION 'Invalid ranking month' USING ERRCODE = '22023';
 END IF;
 voting_key := to_char(to_date(target_month || '-01', 'YYYY-MM-DD') - interval '1 month', 'YYYY-MM');

 IF EXISTS (SELECT 1 FROM club_cycles c WHERE c.club_id = target_club AND c.month = voting_key AND c.status = 'active') THEN
  WITH cv AS (
   SELECT v.id, v.game_id, v.user_id, v.choice, v.reason, v.reason_text, v.created_at
   FROM votes v
   WHERE v.club_id = target_club AND v.vote_month = target_month AND v.choice IN ('would_play', 'would_not_play')
  ), members AS (
   SELECT m.user_id FROM club_memberships m WHERE m.club_id = target_club AND m.status = 'active'
  ), done AS (
   -- Completions count only people in this club (a library can be shared across clubs).
   SELECT p.game_id, p.user_id, p.finished_at
   FROM game_progress p
   WHERE p.status = 'finished'
     AND p.game_id IN (SELECT cv.game_id FROM cv)
     AND p.user_id IN (SELECT members.user_id FROM members)
  ), people AS (
   SELECT u.id,
    CASE WHEN pr.id IS NULL THEN jsonb_build_object('id', u.id, 'name', 'Membro', 'avatar_url', NULL)
     ELSE jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_url', pr.avatar_url, 'avatar_crop', pr.avatar_crop) END AS card
   FROM (SELECT cv.user_id AS id FROM cv UNION SELECT done.user_id FROM done) u
   LEFT JOIN profiles pr ON pr.id = u.id
  ), per_game AS (
   SELECT cv.game_id,
    min(cv.created_at) AS added_at,
    count(*) FILTER (WHERE cv.choice = 'would_play') AS yes,
    count(*) FILTER (WHERE cv.choice = 'would_not_play') AS no,
    coalesce(jsonb_agg(pe.card || jsonb_build_object('reason', cv.reason, 'reasonText', cv.reason_text) ORDER BY cv.created_at, cv.id)
     FILTER (WHERE cv.choice = 'would_play'), '[]'::jsonb) AS would_play,
    coalesce(jsonb_agg(pe.card || jsonb_build_object('reason', cv.reason, 'reasonText', cv.reason_text) ORDER BY cv.created_at, cv.id)
     FILTER (WHERE cv.choice = 'would_not_play'), '[]'::jsonb) AS would_not_play,
    (array_agg(jsonb_build_object('choice', cv.choice, 'reason', cv.reason, 'reason_text', cv.reason_text)) FILTER (WHERE cv.user_id = me))[1] AS mine
   FROM cv JOIN people pe ON pe.id = cv.user_id
   GROUP BY cv.game_id
  ), completions AS (
   SELECT d.game_id, count(*) AS n, bool_or(d.user_id = me) AS by_me,
    jsonb_agg(pe.card ORDER BY d.finished_at NULLS LAST, d.user_id) AS people
   FROM done d JOIN people pe ON pe.id = d.user_id
   GROUP BY d.game_id
  )
  SELECT jsonb_build_object('mode', 'live', 'items', coalesce(jsonb_agg(jsonb_build_object(
    'game', jsonb_build_object('id', g.id, 'igdb_id', g.igdb_id, 'title', g.title, 'duration_hours', g.duration_hours,
      'average_rating', g.average_rating, 'release_year', g.release_year, 'image_url', g.image_url, 'genres', g.genres,
      'platforms', g.platforms, 'platform_ids', g.platform_ids),
    'added_at', pg.added_at,
    'would_play', pg.would_play,
    'would_not_play', pg.would_not_play,
    'would_play_count', pg.yes,
    'would_not_play_count', pg.no,
    'points', pg.yes - pg.no,
    'completed_by', coalesce(c.people, '[]'::jsonb),
    'completed_count', coalesce(c.n, 0),
    'completed_by_me', coalesce(c.by_me, false),
    'my_choice', pg.mine->>'choice',
    'my_reason', pg.mine->>'reason',
    'my_reason_text', pg.mine->>'reason_text',
    'in_backlog', EXISTS (SELECT 1 FROM backlogs b WHERE b.user_id = me AND b.game_id = g.id)
   ) ORDER BY pg.yes - pg.no DESC, pg.yes DESC, pg.no, g.title), '[]'::jsonb))
  INTO result
  FROM per_game pg
  JOIN games g ON g.id = pg.game_id
  LEFT JOIN completions c ON c.game_id = pg.game_id;
 ELSE
  WITH snaps AS (
   SELECT s.* FROM ranking_snapshots s WHERE s.club_id = target_club AND s.voting_month = voting_key
  ), people AS (
   SELECT u.id,
    CASE WHEN pr.id IS NULL THEN jsonb_build_object('id', u.id, 'name', 'Membro', 'avatar_url', NULL)
     ELSE jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_url', pr.avatar_url, 'avatar_crop', pr.avatar_crop) END AS card
   FROM (
    SELECT DISTINCT x.id
    FROM snaps, unnest(snaps.would_play_user_ids || snaps.would_not_play_user_ids || snaps.completed_user_ids || snaps.voter_ids) AS x(id)
   ) u
   LEFT JOIN profiles pr ON pr.id = u.id
  )
  SELECT jsonb_build_object('mode', 'snapshot', 'items', coalesce(jsonb_agg(jsonb_build_object(
    'game', jsonb_build_object('id', g.id, 'igdb_id', g.igdb_id, 'title', g.title, 'duration_hours', g.duration_hours,
      'average_rating', g.average_rating, 'release_year', g.release_year, 'image_url', g.image_url, 'genres', g.genres,
      'platforms', g.platforms, 'platform_ids', g.platform_ids),
    'position', s.position,
    'added_at', s.finalized_at,
    'would_play', (SELECT coalesce(jsonb_agg(pe.card ORDER BY o.n), '[]'::jsonb) FROM unnest(s.would_play_user_ids) WITH ORDINALITY o(id, n) JOIN people pe ON pe.id = o.id),
    'would_not_play', (SELECT coalesce(jsonb_agg(pe.card ORDER BY o.n), '[]'::jsonb) FROM unnest(s.would_not_play_user_ids) WITH ORDINALITY o(id, n) JOIN people pe ON pe.id = o.id),
    'voters', (SELECT coalesce(jsonb_agg(pe.card ORDER BY o.n), '[]'::jsonb) FROM unnest(s.voter_ids) WITH ORDINALITY o(id, n) JOIN people pe ON pe.id = o.id),
    'completed_by', (SELECT coalesce(jsonb_agg(pe.card ORDER BY o.n), '[]'::jsonb) FROM unnest(s.completed_user_ids) WITH ORDINALITY o(id, n) JOIN people pe ON pe.id = o.id),
    'would_play_count', s.would_play_count,
    'would_not_play_count', s.would_not_play_count,
    'points', s.would_play_count - s.would_not_play_count,
    'vote_count', s.vote_count,
    'completed_count', s.completed_count,
    'completed_by_me', me = ANY (s.completed_user_ids),
    'playtime_points', s.playtime_points,
    'rating_multiplier', s.rating_multiplier,
    'legacy_total_points', coalesce(s.legacy_total_points, s.total_points),
    'my_choice', CASE WHEN me = ANY (s.would_play_user_ids) THEN 'would_play'
                      WHEN me = ANY (s.would_not_play_user_ids) THEN 'would_not_play' END,
    'in_backlog', EXISTS (SELECT 1 FROM backlogs b WHERE b.user_id = me AND b.game_id = s.game_id)
   ) ORDER BY s.position, g.title), '[]'::jsonb))
  INTO result
  FROM snaps s
  JOIN games g ON g.id = s.game_id;
 END IF;

 RETURN result;
END $$;

REVOKE EXECUTE ON FUNCTION public.club_ranking(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_ranking(uuid, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
