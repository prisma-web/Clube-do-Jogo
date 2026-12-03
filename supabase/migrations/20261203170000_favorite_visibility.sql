BEGIN;

ALTER TABLE public.favorite_games ADD COLUMN IF NOT EXISTS hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.favorite_games DROP CONSTRAINT IF EXISTS favorite_games_position_range;
ALTER TABLE public.favorite_games ADD CONSTRAINT favorite_games_position_range
  CHECK (position IS NULL OR position BETWEEN 1 AND 500);

ALTER POLICY favorites_read_profile ON public.favorite_games USING (
  position IS NOT NULL OR NOT hidden OR game_id = ANY (public.profile_backdrop_game_ids(user_id)));

CREATE OR REPLACE FUNCTION public.profile_preview_favorites(as_follower boolean DEFAULT false) RETURNS SETOF public.favorite_games
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT f.* FROM favorite_games f
 WHERE f.user_id = auth.uid() AND session_assured() AND is_catalog_game(f.game_id)
   AND (f.position IS NOT NULL OR NOT f.hidden OR f.game_id = ANY (profile_backdrop_game_ids(f.user_id)));
$$;

CREATE OR REPLACE FUNCTION public.arrange_favorite_games(shown_ids uuid[], hidden_ids uuid[] DEFAULT '{}'::uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); shown uuid[] := coalesce(shown_ids, '{}'::uuid[]); concealed uuid[] := coalesce(hidden_ids, '{}'::uuid[]);
BEGIN
 IF me IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF cardinality(shown) + cardinality(concealed) > 500
  OR cardinality(shown) + cardinality(concealed) <> (SELECT count(DISTINCT g) FROM unnest(shown || concealed) g) THEN
  RAISE EXCEPTION 'favorites_order_invalid' USING ERRCODE = 'P0001', HINT = 'A ordem dos favoritos não é válida. Abra de novo e tente outra vez.';
 END IF;
 IF NOT consume_request_limit('diary') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 UPDATE favorite_games f SET position = NULL WHERE f.user_id = me AND f.position IS NOT NULL;
 UPDATE favorite_games f SET position = t.n::smallint, hidden = false
 FROM unnest(shown) WITH ORDINALITY AS t(g, n) WHERE f.user_id = me AND f.game_id = t.g;
 UPDATE favorite_games f SET hidden = true WHERE f.user_id = me AND f.game_id = ANY (concealed) AND NOT f.hidden;
END $$;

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
 UPDATE favorite_games f SET position = NULL WHERE f.user_id = me AND f.position <= 5;
 INSERT INTO favorite_games AS f (user_id, game_id, position)
 SELECT me, t.g, t.n::smallint FROM unnest(wanted) WITH ORDINALITY AS t(g, n)
 ON CONFLICT (user_id, game_id) DO UPDATE SET position = EXCLUDED.position;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('game_id', f.game_id, 'position', f.position) ORDER BY f.position), '[]'::jsonb)
         FROM favorite_games f WHERE f.user_id = me AND f.position IS NOT NULL);
END $$;

REVOKE ALL ON FUNCTION public.arrange_favorite_games(uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.arrange_favorite_games(uuid[], uuid[]) TO authenticated, service_role;

COMMIT;
