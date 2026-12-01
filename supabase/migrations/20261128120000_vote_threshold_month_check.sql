BEGIN;
ALTER TABLE public.vote_threshold_notification_states
  DROP CONSTRAINT IF EXISTS vote_threshold_notification_states_vote_month_check,
  ADD CONSTRAINT vote_threshold_notification_states_vote_month_check CHECK (vote_month ~ '^\d{4}-(0[1-9]|1[0-2])$');
COMMIT;
