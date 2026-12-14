BEGIN;

DO $$
BEGIN
  IF to_regnamespace('supabase_migrations') IS NOT NULL
     OR to_regprocedure('auth_compat.uid()') IS NULL
     OR to_regclass('private.deleted_accounts') IS NULL THEN
    RAISE EXCEPTION 'Expected a prepared Neon app database';
  END IF;
END $$;

ALTER TABLE public.games ADD COLUMN IF NOT EXISTS rawg_id integer;
CREATE UNIQUE INDEX IF NOT EXISTS games_rawg_id_key ON public.games (rawg_id);

DROP POLICY IF EXISTS "Permitir insercao de jogo finalizado proprio" ON public.completed_games;
DROP POLICY IF EXISTS "Permitir exclusao de jogo finalizado proprio" ON public.completed_games;

COMMIT;
