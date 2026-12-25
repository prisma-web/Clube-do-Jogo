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

CREATE INDEX IF NOT EXISTS published_games_slug_prefix ON cgdb.published_games (slug text_pattern_ops) WHERE slug IS NOT NULL;

CREATE OR REPLACE FUNCTION cgdb.game_slug_taken(wanted text, target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = cgdb, pg_catalog AS $$
 SELECT EXISTS (SELECT 1 FROM cgdb.published_games p WHERE p.slug = wanted AND p.id <> target)
  OR EXISTS (SELECT 1 FROM cgdb.game_slug_history h WHERE h.slug = wanted AND h.game_id <> target);
$$;

CREATE OR REPLACE FUNCTION cgdb.pick_game_slug(base text, release_year integer, target uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = cgdb, pg_catalog AS $$
DECLARE
 numbered integer;
BEGIN
 IF coalesce(current_setting('cgdb.game_slug_backfill', true), '') <> 'on' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('game_slug:' || base, 0));
 END IF;
 IF NOT cgdb.game_slug_taken(base, target) THEN
  RETURN base;
 END IF;
 IF coalesce(release_year, 0) > 0 AND NOT cgdb.game_slug_taken(base || '-' || release_year, target) THEN
  RETURN base || '-' || release_year;
 END IF;
 WITH used AS (
  SELECT substr(x.slug, char_length(base) + 2)::integer AS n
  FROM (
   SELECT p.slug FROM cgdb.published_games p
   WHERE p.slug ~>=~ (base || '-') AND p.slug ~<~ (base || '.') AND p.id <> target
   UNION ALL SELECT h.slug FROM cgdb.game_slug_history h
   WHERE h.slug ~>=~ (base || '-') AND h.slug ~<~ (base || '.') AND h.game_id <> target
  ) x
  WHERE x.slug ~ ('^' || base || '-[0-9]{1,9}$')
 )
 SELECT min(c.n) INTO numbered
 FROM (SELECT 2 AS n UNION SELECT u.n + 1 FROM used u WHERE u.n >= 2) c
 WHERE NOT EXISTS (SELECT 1 FROM used u WHERE u.n = c.n);
 RETURN base || '-' || numbered;
END $$;

CREATE OR REPLACE FUNCTION cgdb.game_slug_base(payload jsonb, target uuid) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = cgdb, pg_catalog AS $$
 SELECT coalesce(nullif(cgdb.link_slugify(payload->>'title'), ''), 'jogo-' || left(replace(target::text, '-', ''), 8));
$$;

CREATE OR REPLACE FUNCTION cgdb.game_release_year(payload jsonb) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = cgdb, pg_catalog AS $$
 SELECT CASE WHEN payload->>'release_year' ~ '^[0-9]{4}$' THEN (payload->>'release_year')::integer END;
$$;

CREATE OR REPLACE FUNCTION cgdb.assign_game_slug() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = cgdb, pg_catalog AS $$
DECLARE
 kept text;
 base text := cgdb.game_slug_base(NEW.payload, NEW.id);
 old_base text;
BEGIN
 IF TG_OP = 'UPDATE' THEN
  kept := OLD.slug;
  old_base := cgdb.game_slug_base(OLD.payload, OLD.id);
 END IF;
 IF kept IS NOT NULL AND (kept = base OR (old_base = base AND kept ~ ('^' || base || '-[0-9]+$')
     AND cgdb.game_slug_taken(base, NEW.id))) THEN
  NEW.slug := kept;
 ELSE
  NEW.slug := cgdb.pick_game_slug(base, cgdb.game_release_year(NEW.payload), NEW.id);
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

REVOKE ALL ON FUNCTION cgdb.link_slugify(text), cgdb.game_slug_taken(text, uuid), cgdb.pick_game_slug(text, integer, uuid),
  cgdb.game_slug_base(jsonb, uuid), cgdb.game_release_year(jsonb), cgdb.assign_game_slug(),
  cgdb.keep_game_slug_history() FROM PUBLIC;

CREATE OR REPLACE TRIGGER set_game_slug BEFORE INSERT OR UPDATE OF payload ON cgdb.published_games
  FOR EACH ROW EXECUTE FUNCTION cgdb.assign_game_slug();
CREATE OR REPLACE TRIGGER track_game_slug AFTER INSERT OR UPDATE OF payload ON cgdb.published_games
  FOR EACH ROW EXECUTE FUNCTION cgdb.keep_game_slug_history();

LOCK TABLE cgdb.published_games IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
 item record;
BEGIN
 PERFORM set_config('cgdb.game_slug_backfill', 'on', true);
 FOR item IN
  SELECT p.id, p.payload FROM cgdb.published_games p JOIN cgdb.catalog_index i ON i.id = p.id
  WHERE p.slug IS NULL
  ORDER BY i.created_at, cgdb.game_release_year(p.payload) NULLS LAST, p.id
 LOOP
  UPDATE cgdb.published_games
  SET slug = cgdb.pick_game_slug(cgdb.game_slug_base(item.payload, item.id), cgdb.game_release_year(item.payload), item.id)
  WHERE id = item.id;
 END LOOP;
 PERFORM set_config('cgdb.game_slug_backfill', '', true);
END $$;

COMMIT;
