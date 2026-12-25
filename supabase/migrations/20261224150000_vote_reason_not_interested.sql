-- ci: destructive-approved re-creates the vote reason check with one more accepted reason (not_interested); a superset of the old list, so every existing row still passes; no data change
BEGIN;

ALTER TABLE public.votes DROP CONSTRAINT IF EXISTS votes_reason_check;
ALTER TABLE public.votes ADD CONSTRAINT votes_reason_check CHECK (
 reason IS NULL OR reason IN ('played_before', 'cannot_run', 'too_expensive', 'too_long', 'not_interested', 'played_similar', 'other'));

COMMIT;
