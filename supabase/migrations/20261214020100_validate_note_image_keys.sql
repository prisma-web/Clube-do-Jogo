BEGIN;

ALTER TABLE public.game_notes VALIDATE CONSTRAINT game_notes_image_key_check;
ALTER TABLE public.cycle_note_snapshots VALIDATE CONSTRAINT cycle_note_snapshots_image_key_check;
ALTER TABLE public.game_notes VALIDATE CONSTRAINT game_notes_check;

COMMIT;
