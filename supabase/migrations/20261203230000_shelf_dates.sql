BEGIN;

ALTER TABLE public.game_statuses DISABLE TRIGGER guard_diary_write;
UPDATE public.game_statuses SET updated_at = created_at
WHERE updated_at = (SELECT min(s.updated_at) FROM public.game_statuses s) AND created_at < updated_at;
ALTER TABLE public.game_statuses ENABLE TRIGGER guard_diary_write;

COMMIT;
