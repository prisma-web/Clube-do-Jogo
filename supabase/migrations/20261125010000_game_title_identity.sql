-- ci: destructive-approved drops the unique constraint on games.title (a title no longer identifies a game; a lookup index replaces it); no data change
BEGIN;
CREATE INDEX IF NOT EXISTS games_title_lookup_idx ON public.games(title);
DO $$
DECLARE title_column smallint; title_constraint record;
BEGIN
 SELECT attnum INTO STRICT title_column
 FROM pg_attribute WHERE attrelid='public.games'::regclass AND attname='title' AND NOT attisdropped;
 FOR title_constraint IN
  SELECT conname FROM pg_constraint
  WHERE conrelid='public.games'::regclass AND contype='u'
    AND conkey=ARRAY[title_column]::smallint[]
 LOOP
  EXECUTE format('ALTER TABLE public.games DROP CONSTRAINT %I', title_constraint.conname);
 END LOOP;
END $$;
COMMIT;
