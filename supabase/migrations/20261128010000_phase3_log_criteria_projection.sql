-- Phase 3 (docs/phase3-redesign.md §1, §2): the diary is the only personal input.
--
-- 1. game_logs.rating_details: optional per-criterion half stars of one session. Keys are the
--    criteria of game_progress.rating_details (graphics, gameplay, story, music, fun); each value
--    is null or an integer 1-10 (half stars, like game_logs.rating). Named limit (23514):
--    game_logs_rating_details_shape.
-- 2. Projection to the clubs: game_progress (one row per person and game) is what the club
--    screens, the cycle snapshots and "1 zerou · 5 jogando" read. When the game is the active
--    cycle game of a club the person is an active member of:
--      game_statuses playing/paused      -> game_progress 'started'
--      game_statuses finished/completed  -> game_progress 'finished'
--      a log with a rating (insert/edit) -> rating and rating_details of the latest rated session
--    want/abandoned and removing a status leave game_progress alone. Dates follow
--    transitionProgress (packages/domain/src/progress.ts): started_at is kept once set,
--    finished_at is set when the row becomes finished and cleared when it leaves it.
--    The projection writes game_progress with 'clube.sync_origin' = 'status', so
--    sync_status_from_library does not answer it, and it ignores status changes made under
--    'library' (those came from game_progress or the legacy library in the first place).
-- 3. game_club_relations(game): the game page's "Nos seus clubes": for every club of the caller,
--    the cycles that had the game and the open vote it is in (with its "jogaria" count).
--
-- Additive and idempotent: a nullable column, a constraint that every existing row (all NULL)
-- satisfies, functions and triggers created or replaced. No backfill.
BEGIN;

ALTER TABLE public.game_logs ADD COLUMN IF NOT EXISTS rating_details jsonb;
ALTER TABLE public.game_logs DROP CONSTRAINT IF EXISTS game_logs_rating_details_shape;
ALTER TABLE public.game_logs ADD CONSTRAINT game_logs_rating_details_shape CHECK (
  rating_details IS NULL OR (
    jsonb_typeof(rating_details) = 'object'
    AND NOT jsonb_path_exists(rating_details, '$.keyvalue() ? (!(@.key like_regex "^(graphics|gameplay|story|music|fun)$"))')
    AND NOT jsonb_path_exists(rating_details, '$.* ? (@.type() != "number" && @.type() != "null")')
    AND NOT jsonb_path_exists(rating_details, '$.* ? (@.type() == "number" && (@ < 1 || @ > 10 || @ != @.floor()))')
  ));
GRANT UPDATE (rating_details) ON public.game_logs TO authenticated;

-- ---------------------------------------------------------------- projection
-- Writes the person's game_progress row for a game that is the active cycle game of one of
-- their clubs. next_status NULL keeps the status (a new row starts as 'started': a rated
-- session means the game was played); set_rating false keeps rating and details.
CREATE OR REPLACE FUNCTION public.project_diary_progress(
  target_user uuid, target_game uuid, next_status text, set_rating boolean, next_rating numeric, next_details jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 previous_origin text := coalesce(current_setting('clube.sync_origin', true), '');
 details jsonb := CASE WHEN next_details = '{}'::jsonb THEN NULL ELSE next_details END;
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM club_cycles cc
   JOIN club_memberships m ON m.club_id = cc.club_id AND m.user_id = target_user AND m.status = 'active'
   JOIN clubs c ON c.id = cc.club_id AND c.archived_at IS NULL
   WHERE cc.status = 'active' AND cc.game_id = target_game) THEN
  RETURN;
 END IF;
 PERFORM set_config('clube.sync_origin', 'status', true);
 INSERT INTO game_progress AS p (user_id, game_id, status, started_at, finished_at, rating, rating_mode, rating_details, updated_at)
 VALUES (target_user, target_game, coalesce(next_status, 'started'), now(),
         CASE WHEN next_status = 'finished' THEN now() END,
         CASE WHEN set_rating THEN next_rating END,
         CASE WHEN set_rating AND details IS NOT NULL THEN 'detailed' ELSE 'simple' END,
         CASE WHEN set_rating THEN details END,
         now())
 ON CONFLICT (user_id, game_id) DO UPDATE SET
  status = coalesce(next_status, CASE WHEN p.status = 'not_started' THEN 'started' ELSE p.status END),
  started_at = coalesce(p.started_at, now()),
  finished_at = CASE
    WHEN next_status IS NULL THEN p.finished_at
    WHEN next_status = 'finished' THEN CASE WHEN p.status = 'finished' THEN coalesce(p.finished_at, now()) ELSE now() END
    ELSE NULL END,
  rating = CASE WHEN set_rating THEN next_rating ELSE p.rating END,
  rating_mode = CASE WHEN NOT set_rating THEN p.rating_mode WHEN details IS NOT NULL THEN 'detailed' ELSE 'simple' END,
  rating_details = CASE WHEN set_rating THEN details ELSE p.rating_details END,
  updated_at = now();
 PERFORM set_config('clube.sync_origin', previous_origin, true);
END $$;

CREATE OR REPLACE FUNCTION public.project_status_to_progress() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mapped text;
BEGIN
 IF current_setting('clube.sync_origin', true) = 'library' THEN RETURN NULL; END IF;
 IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NULL; END IF;
 mapped := CASE NEW.status WHEN 'playing' THEN 'started' WHEN 'paused' THEN 'started'
                           WHEN 'finished' THEN 'finished' WHEN 'completed' THEN 'finished' END;
 IF mapped IS NOT NULL THEN
  PERFORM project_diary_progress(NEW.user_id, NEW.game_id, mapped, false, NULL, NULL);
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS project_status_to_progress ON public.game_statuses;
CREATE TRIGGER project_status_to_progress AFTER INSERT OR UPDATE OF status ON public.game_statuses
  FOR EACH ROW EXECUTE FUNCTION public.project_status_to_progress();

-- The club sees the rating of the latest rated session (by day played, then by when it was
-- written), so editing an older session does not replace a newer rating. Clearing the only
-- rating leaves the club's value as it was.
CREATE OR REPLACE FUNCTION public.project_log_to_progress() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE latest record;
BEGIN
 IF TG_OP = 'INSERT' AND NEW.rating IS NULL THEN RETURN NULL; END IF;
 IF TG_OP = 'UPDATE' AND NEW.rating IS NOT DISTINCT FROM OLD.rating
    AND NEW.rating_details IS NOT DISTINCT FROM OLD.rating_details
    AND NEW.played_on IS NOT DISTINCT FROM OLD.played_on THEN
  RETURN NULL;
 END IF;
 SELECT l.rating, l.rating_details INTO latest FROM game_logs l
 WHERE l.user_id = NEW.user_id AND l.game_id = NEW.game_id AND l.rating IS NOT NULL
 ORDER BY l.played_on DESC, l.created_at DESC LIMIT 1;
 IF FOUND THEN
  PERFORM project_diary_progress(NEW.user_id, NEW.game_id, NULL, true, latest.rating, latest.rating_details);
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS project_log_to_progress ON public.game_logs;
CREATE TRIGGER project_log_to_progress AFTER INSERT OR UPDATE OF rating, rating_details, played_on ON public.game_logs
  FOR EACH ROW EXECUTE FUNCTION public.project_log_to_progress();

-- ---------------------------------------------------------------- "Nos seus clubes"
-- One element per relation, RLS applies (invoker): kind 'current' (the active cycle's game),
-- 'voting' (has votes in the active cycle's open vote; would_play counts "Jogaria"), 'past'
-- (the game of a closed cycle). Ordered current, voting, past (newest month first).
CREATE OR REPLACE FUNCTION public.game_club_relations(target_game uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 WITH mine AS (
   SELECT c.id, c.name, c.slug FROM clubs c WHERE c.id = ANY ((SELECT my_club_ids())::uuid[])
 ), relations AS (
   SELECT CASE cc.status WHEN 'active' THEN 'current' ELSE 'past' END AS kind,
          mine.id AS club_id, mine.name, mine.slug, cc.month, NULL::integer AS would_play
   FROM club_cycles cc JOIN mine ON mine.id = cc.club_id
   WHERE cc.game_id = target_game
   UNION ALL
   SELECT 'voting', mine.id, mine.name, mine.slug, cc.month,
          (count(*) FILTER (WHERE v.choice = 'would_play'))::integer
   FROM club_cycles cc JOIN mine ON mine.id = cc.club_id
   JOIN votes v ON v.club_id = cc.club_id AND v.game_id = target_game
    AND v.vote_month = to_char(to_date(cc.month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM')
   WHERE cc.status = 'active' AND cc.game_id IS DISTINCT FROM target_game
   GROUP BY mine.id, mine.name, mine.slug, cc.month
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'kind', kind, 'club_id', club_id, 'club_name', name, 'club_slug', slug, 'month', month, 'would_play', would_play)
   ORDER BY CASE kind WHEN 'current' THEN 0 WHEN 'voting' THEN 1 ELSE 2 END, month DESC, name), '[]'::jsonb)
 FROM relations;
$$;

REVOKE ALL ON FUNCTION public.project_diary_progress(uuid, uuid, text, boolean, numeric, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.project_status_to_progress() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.project_log_to_progress() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.game_club_relations(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.game_club_relations(uuid) TO authenticated, service_role;

COMMIT;
