BEGIN;

ALTER TABLE public.games ADD COLUMN IF NOT EXISTS release_date text
  CONSTRAINT games_release_date_format CHECK (release_date ~ '^\d{4}(-\d{2}(-\d{2})?)?$');
GRANT SELECT (release_date) ON public.games TO anon;

CREATE INDEX IF NOT EXISTS published_games_release ON cgdb.published_games
  ((COALESCE(payload->>'release_date', payload->>'release_year') COLLATE "C") DESC NULLS LAST) WHERE listed;

CREATE OR REPLACE FUNCTION public.project_catalog_game(payload jsonb) RETURNS public.games
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE canonical uuid=(payload->>'id')::uuid; domain_id uuid; current_revision integer; result games;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(canonical::text,0));
 SELECT game_id,revision INTO domain_id,current_revision FROM catalog_game_links WHERE catalog_id=canonical;
 IF current_revision >= (payload->>'revision')::integer THEN
  SELECT * INTO result FROM games WHERE id=domain_id; RETURN result;
 END IF;
 domain_id=coalesce(domain_id,canonical);
 INSERT INTO games(id,title,description,release_year,release_date,average_rating,genres,platforms,screenshot_urls,trailer_url,duration_hours,image_url)
 VALUES(domain_id,payload->>'title',payload->>'description',(payload->>'release_year')::integer,payload->>'release_date',(payload->>'average_rating')::numeric,
 ARRAY(SELECT jsonb_array_elements_text(payload->'genres')),ARRAY(SELECT jsonb_array_elements_text(payload->'platforms')),
 ARRAY(SELECT jsonb_array_elements_text(payload->'screenshot_urls')),payload->>'trailer_url',(payload->>'duration_hours')::numeric,coalesce(payload->>'image_url','/game-placeholder.svg'))
 ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,release_year=EXCLUDED.release_year,release_date=EXCLUDED.release_date,
 average_rating=EXCLUDED.average_rating,genres=EXCLUDED.genres,platforms=EXCLUDED.platforms,screenshot_urls=EXCLUDED.screenshot_urls,
 trailer_url=EXCLUDED.trailer_url,duration_hours=EXCLUDED.duration_hours,image_url=EXCLUDED.image_url RETURNING * INTO result;
 INSERT INTO catalog_game_links(catalog_id,game_id,revision) VALUES(canonical,domain_id,(payload->>'revision')::integer)
 ON CONFLICT(catalog_id) DO UPDATE SET revision=EXCLUDED.revision;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.project_catalog_game(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.project_catalog_game(jsonb) TO service_role;

COMMIT;
