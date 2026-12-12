BEGIN;

CREATE OR REPLACE FUNCTION public.project_catalog_games(payloads jsonb)
RETURNS TABLE(catalog_id uuid, game jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 item jsonb;
 current_game jsonb;
BEGIN
 FOR item IN SELECT value FROM jsonb_array_elements(payloads) ORDER BY value->>'id' LOOP
  SELECT to_jsonb(g) INTO current_game
  FROM public.catalog_game_links l
  JOIN public.games g ON g.id = l.game_id
  WHERE l.catalog_id = (item->>'id')::uuid AND l.revision >= (item->>'revision')::integer;
  IF current_game IS NULL THEN
   BEGIN
    current_game := to_jsonb(public.project_catalog_game(item));
   EXCEPTION WHEN unique_violation THEN
    current_game := NULL;
   END;
  END IF;
  catalog_id := (item->>'id')::uuid;
  game := CASE WHEN current_game->>'id' IS NULL THEN NULL ELSE current_game END;
  RETURN NEXT;
 END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.project_catalog_games(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.project_catalog_games(jsonb) TO service_role;

COMMIT;
