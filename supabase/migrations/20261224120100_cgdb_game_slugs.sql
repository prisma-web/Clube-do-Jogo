BEGIN;

-- ci: catalog-neon-updated infra/catalog-db/neon/004_game_slugs.sql adds the game slugs
ALTER TABLE cgdb.published_games ADD COLUMN IF NOT EXISTS slug text;
CREATE UNIQUE INDEX IF NOT EXISTS published_games_slug_key ON cgdb.published_games (slug) WHERE slug IS NOT NULL;

CREATE TABLE IF NOT EXISTS cgdb.game_slug_history (
  slug text PRIMARY KEY,
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  retired_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS game_slug_history_game ON cgdb.game_slug_history (game_id);
REVOKE ALL ON cgdb.game_slug_history FROM PUBLIC;
GRANT SELECT ON cgdb.game_slug_history TO catalog_reader;

CREATE OR REPLACE FUNCTION cgdb.link_slugify(source text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE
 plain text := regexp_replace(lower(regexp_replace(normalize(coalesce(source, ''), NFD), '[̀-ͯ]', '', 'g')), '[''’`]', '', 'g');
 cut text;
 boundary integer;
BEGIN
 plain := btrim(regexp_replace(plain, '[^a-z0-9]+', '-', 'g'), '-');
 IF char_length(plain) <= 60 THEN RETURN plain; END IF;
 cut := left(plain, 61);
 boundary := strpos(reverse(cut), '-');
 RETURN rtrim(CASE WHEN boundary > 0 AND boundary < 61 THEN left(cut, 61 - boundary) ELSE left(plain, 60) END, '-');
END $$;

CREATE OR REPLACE FUNCTION cgdb.pick_game_slug(base text, release_year integer, target uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = cgdb, pg_catalog AS $$
DECLARE
 attempt integer := 0;
 dated boolean := coalesce(release_year, 0) > 0;
 candidate text;
BEGIN
 LOOP
  candidate := CASE
   WHEN attempt = 0 THEN base
   WHEN dated AND attempt = 1 THEN base || '-' || release_year
   ELSE base || '-' || (attempt + CASE WHEN dated THEN 0 ELSE 1 END)
  END;
  PERFORM pg_advisory_xact_lock(hashtextextended('game_slug:' || candidate, 0));
  IF NOT EXISTS (SELECT 1 FROM cgdb.published_games p WHERE p.slug = candidate AND p.id <> target)
     AND NOT EXISTS (SELECT 1 FROM cgdb.game_slug_history h WHERE h.slug = candidate AND h.game_id <> target) THEN
   RETURN candidate;
  END IF;
  attempt := attempt + 1;
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION cgdb.assign_game_slug() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = cgdb, pg_catalog AS $$
DECLARE
 kept text;
 base text := coalesce(nullif(cgdb.link_slugify(NEW.payload->>'title'), ''), 'jogo-' || left(replace(NEW.id::text, '-', ''), 8));
 year integer := CASE WHEN NEW.payload->>'release_year' ~ '^[0-9]{4}$' THEN (NEW.payload->>'release_year')::integer END;
BEGIN
 IF TG_OP = 'UPDATE' THEN
  kept := OLD.slug;
 END IF;
 IF kept IS NOT NULL AND (kept = base OR kept ~ ('^' || base || '-[0-9]+$')) THEN
  NEW.slug := kept;
 ELSE
  NEW.slug := cgdb.pick_game_slug(base, year, NEW.id);
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION cgdb.keep_game_slug_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = cgdb, pg_catalog AS $$
BEGIN
 DELETE FROM cgdb.game_slug_history h WHERE h.slug = NEW.slug AND h.game_id = NEW.id;
 IF TG_OP = 'UPDATE' AND OLD.slug IS NOT NULL AND OLD.slug <> NEW.slug THEN
  INSERT INTO cgdb.game_slug_history AS h (slug, game_id) VALUES (OLD.slug, NEW.id)
  ON CONFLICT (slug) DO UPDATE SET game_id = EXCLUDED.game_id, retired_at = now();
 END IF;
 RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION cgdb.link_slugify(text), cgdb.pick_game_slug(text, integer, uuid), cgdb.assign_game_slug(),
  cgdb.keep_game_slug_history() FROM PUBLIC;

CREATE OR REPLACE TRIGGER set_game_slug BEFORE INSERT OR UPDATE OF payload ON cgdb.published_games
  FOR EACH ROW EXECUTE FUNCTION cgdb.assign_game_slug();
CREATE OR REPLACE TRIGGER track_game_slug AFTER INSERT OR UPDATE OF payload ON cgdb.published_games
  FOR EACH ROW EXECUTE FUNCTION cgdb.keep_game_slug_history();

DO $$
DECLARE
 item record;
BEGIN
 FOR item IN
  SELECT p.id FROM cgdb.published_games p JOIN cgdb.catalog_index i ON i.id = p.id
  WHERE p.slug IS NULL
  ORDER BY i.created_at, CASE WHEN p.payload->>'release_year' ~ '^[0-9]{4}$' THEN (p.payload->>'release_year')::integer END NULLS LAST, p.id
 LOOP
  UPDATE cgdb.published_games SET payload = payload WHERE id = item.id;
 END LOOP;
END $$;

COMMIT;
