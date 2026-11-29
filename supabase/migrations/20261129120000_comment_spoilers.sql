BEGIN;

ALTER TABLE public.club_comments
  ADD COLUMN IF NOT EXISTS spoiler BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS spoiler_hint TEXT;

ALTER TABLE public.club_comments DROP CONSTRAINT IF EXISTS club_comments_spoiler_hint_check;
ALTER TABLE public.club_comments ADD CONSTRAINT club_comments_spoiler_hint_check
  CHECK (spoiler_hint IS NULL OR (spoiler AND CHAR_LENGTH(BTRIM(spoiler_hint)) BETWEEN 1 AND 80)) NOT VALID;
ALTER TABLE public.club_comments VALIDATE CONSTRAINT club_comments_spoiler_hint_check;

COMMIT;
