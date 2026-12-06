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
