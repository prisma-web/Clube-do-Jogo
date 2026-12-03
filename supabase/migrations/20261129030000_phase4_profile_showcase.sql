BEGIN;

ALTER TABLE public.favorite_games DROP CONSTRAINT IF EXISTS favorite_games_position_range;
ALTER TABLE public.favorite_games ADD CONSTRAINT favorite_games_position_range
  CHECK (position IS NULL OR position BETWEEN 1 AND 5);

CREATE OR REPLACE FUNCTION public.set_favorite_games(game_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); wanted uuid[] := coalesce(game_ids, '{}'::uuid[]);
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF cardinality(wanted) > 5 OR cardinality(wanted) <> (SELECT count(DISTINCT g) FROM unnest(wanted) g) THEN
  RAISE EXCEPTION 'favorites_limit' USING ERRCODE = 'P0001', HINT = 'Escolha até cinco jogos diferentes.';
 END IF;
 IF EXISTS (SELECT 1 FROM unnest(wanted) g WHERE g IS NULL OR NOT EXISTS (SELECT 1 FROM games x WHERE x.id = g)) THEN
  RAISE EXCEPTION 'game_not_found' USING ERRCODE = 'P0001', HINT = 'Jogo não encontrado.';
 END IF;
 IF NOT consume_request_limit('diary') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 UPDATE favorite_games f SET position = NULL WHERE f.user_id = me AND f.position IS NOT NULL;
 INSERT INTO favorite_games AS f (user_id, game_id, position)
 SELECT me, t.g, t.n::smallint FROM unnest(wanted) WITH ORDINALITY AS t(g, n)
 ON CONFLICT (user_id, game_id) DO UPDATE SET position = EXCLUDED.position;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('game_id', f.game_id, 'position', f.position) ORDER BY f.position), '[]'::jsonb)
         FROM favorite_games f WHERE f.user_id = me AND f.position IS NOT NULL);
END $$;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS backdrop_tone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS backdrop_game_ids uuid[];
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS backdrop_framing jsonb;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_backdrop_tone_key;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_backdrop_tone_key
  CHECK (backdrop_tone IS NULL OR backdrop_tone ~ '^[a-z][a-z0-9-]{0,23}$');
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_backdrop_games_limit;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_backdrop_games_limit
  CHECK (backdrop_game_ids IS NULL OR (cardinality(backdrop_game_ids) <= 5 AND array_position(backdrop_game_ids, NULL) IS NULL));

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_backdrop_framing_shape;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_backdrop_framing_shape
  CHECK (backdrop_framing IS NULL OR (jsonb_typeof(backdrop_framing) = 'object' AND pg_column_size(backdrop_framing) <= 4096));

GRANT SELECT(backdrop_tone, backdrop_game_ids, backdrop_framing) ON public.profiles TO authenticated;
GRANT UPDATE(backdrop_tone, backdrop_game_ids, backdrop_framing) ON public.profiles TO authenticated;

COMMIT;
