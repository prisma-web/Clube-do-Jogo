-- Indexes for the club-scoped query shapes the apps run on every screen.
--
-- * Ranking "completed by" lookup: game_progress filtered by game_id and status='finished'
--   (lib/data.ts fetchRankingData, quick-voting deck). The only index started with user_id,
--   so each ranked game walked the whole index.
-- * Timeline comments/reactions filter by (club_id, club_month, game_id); the old
--   comments_month_game_idx has no club_id and matched the same game/month in every club.
-- * Ranking votes filter by (club_id, vote_month).
--
-- Plain CREATE INDEX (not CONCURRENTLY): migrations run inside a transaction here and in
-- `supabase db push`. These tables are small in production (club-sized), so the brief
-- SHARE lock on writes is acceptable. If any of them grows large, create the same index
-- by hand first with CREATE INDEX CONCURRENTLY under the same name; IF NOT EXISTS then
-- makes this migration a no-op. The superseded comments_month_game_idx and
-- votes_vote_month_idx are kept until pg_stat_user_indexes confirms they are unused.
BEGIN;
CREATE INDEX IF NOT EXISTS game_progress_finished_game_idx
  ON public.game_progress (game_id) INCLUDE (user_id) WHERE status = 'finished';
CREATE INDEX IF NOT EXISTS club_comments_club_month_game_idx
  ON public.club_comments (club_id, club_month, game_id, created_at);
CREATE INDEX IF NOT EXISTS comment_reactions_club_month_game_idx
  ON public.comment_reactions (club_id, club_month, game_id);
CREATE INDEX IF NOT EXISTS votes_club_month_game_idx
  ON public.votes (club_id, vote_month, game_id);
COMMIT;
