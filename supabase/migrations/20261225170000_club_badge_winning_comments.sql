BEGIN;

CREATE OR REPLACE FUNCTION public.club_badge_input(target_club uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 WITH cycles AS (
  SELECT c.month, c.game_id, CASE WHEN c.status = 'active' THEN 'active' ELSE 'closed' END AS status, c.started_at, c.closed_at
  FROM public.club_cycles c
  WHERE c.club_id = target_club AND c.game_id IS NOT NULL
 ),
 snapshots AS (
  SELECT s.cycle_month, s.game_id, s.user_id, s.status, s.finished_at,
   bool_or(s.status = 'finished') OVER keyed AS any_finished,
   row_number() OVER (keyed ORDER BY s.user_id) AS position
  FROM public.cycle_progress_snapshots s
  WHERE s.club_id = target_club
    AND EXISTS (SELECT 1 FROM cycles c WHERE c.month = s.cycle_month AND c.game_id = s.game_id)
  WINDOW keyed AS (PARTITION BY s.cycle_month, s.game_id)
 ),
 live_games AS (
  SELECT DISTINCT c.game_id FROM cycles c
  WHERE c.status = 'active'
     OR NOT EXISTS (SELECT 1 FROM snapshots s WHERE s.cycle_month = c.month AND s.game_id = c.game_id)
 ),
 comments AS (
  SELECT DISTINCT ON (c.club_month) c.id, c.user_id, c.game_id, c.club_month, c.created_at
  FROM public.comment_reactions r
  JOIN public.club_comments c ON c.id = r.comment_id
  JOIN cycles cy ON cy.month = c.club_month AND cy.game_id = c.game_id
  WHERE r.club_id = target_club AND c.club_id = target_club AND cy.status = 'closed' AND r.user_id <> c.user_id
  GROUP BY c.id
  ORDER BY c.club_month, count(DISTINCT r.user_id) DESC, date_trunc('milliseconds', c.created_at), c.id
 ),
 reactions AS (
  SELECT DISTINCT r.comment_id, r.user_id, r.club_month
  FROM public.comment_reactions r
  WHERE r.club_id = target_club AND r.comment_id IN (SELECT c.id FROM comments c)
 )
 SELECT jsonb_build_object(
  'cycles', coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.month) FROM cycles c), '[]'::jsonb),
  'games', coalesce((SELECT jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'image_url', g.image_url))
   FROM public.games g WHERE g.id IN (SELECT c.game_id FROM cycles c)), '[]'::jsonb),
  'progressSnapshots', coalesce((SELECT jsonb_agg(jsonb_build_object('cycle_month', s.cycle_month, 'game_id', s.game_id,
    'user_id', s.user_id, 'status', s.status, 'finished_at', s.finished_at))
   FROM snapshots s WHERE s.status = 'finished' OR (NOT s.any_finished AND s.position = 1)), '[]'::jsonb),
  'liveProgress', coalesce((SELECT jsonb_agg(jsonb_build_object('game_id', p.game_id, 'user_id', p.user_id,
    'status', p.status, 'finished_at', p.finished_at))
   FROM public.game_progress p
   WHERE p.status = 'finished'
     AND p.game_id IN (SELECT l.game_id FROM live_games l)
     AND p.user_id IN (SELECT m.user_id FROM public.club_memberships m WHERE m.club_id = target_club AND m.status = 'active')), '[]'::jsonb),
  'comments', coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM comments c), '[]'::jsonb),
  'reactions', coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM reactions r), '[]'::jsonb)
 )
$$;

REVOKE ALL ON FUNCTION public.club_badge_input(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_badge_input(uuid) TO authenticated, service_role;

COMMIT;
