-- Club custom games: games a club adds for itself while the catalog does not have them yet.
--
-- 1. A custom game is a row of public.games owned by one club (custom_club_id) and created by a
--    member (created_by). It works everywhere a game id does (cycle game, votes, comments, diary,
--    statuses, notes, lists, favorites) because it IS a games row; nothing else changes shape.
-- 2. Visibility (RLS): catalog games stay readable by every signed-in person, as before. A custom
--    game is readable by active members of its club, plus anyone who already has a personal record
--    of it (an ex-member keeps seeing the games of their own diary). Restrictive policies on the
--    personal tables hide another person's row (log, status, progress, note, backlog, completion,
--    favorite, list item) when its game is hidden from the reader: a diary entry about a
--    club-private game is invisible outside that club, so its title never leaks.
-- 3. Scope (trigger guard_custom_game_reference): a custom game may only be referenced by its own
--    club's rows (club_id) or by people who are active members (or already have history with it);
--    never by the legacy single-club tables or by catalog links. Merged games take no new rows.
-- 4. Writes: create_custom_game, update_custom_game, delete_custom_game (members create; the
--    creator or a club admin edits; delete only when nothing references the game). Direct writes
--    to games stay impossible for clients (no write policies), and a trigger keeps custom rows
--    untouchable by other write paths (e.g. project_catalog_game cannot overwrite one).
-- 5. Promotion pipeline (service_role only): custom_game_suggestions() lists what clubs asked for,
--    grouped by normalized title, with a demand score; merge_custom_game(custom, official) moves
--    every reference to the official catalog game in one transaction and keeps the custom row,
--    marked merged_into, for audit.
--
-- Named errors (message): custom_game_scope (42501), custom_game_merged, custom_game_in_use,
-- custom_game_invalid, custom_game_not_found, custom_game_merge_conflict, club_member_required
-- (42501), custom_game_edit_denied (42501), rate_limited (P0001).
--
-- Additive and idempotent: nullable columns, constraints that every existing (catalog) row already
-- satisfies, new functions, triggers and policies. Existing policies are not altered.
BEGIN;

-- ---------------------------------------------------------------- columns and constraints
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS custom_club_id uuid REFERENCES public.clubs(id);
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS merged_into uuid REFERENCES public.games(id);
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS merged_at timestamptz;

ALTER TABLE public.games DROP CONSTRAINT IF EXISTS games_custom_merge_shape;
ALTER TABLE public.games ADD CONSTRAINT games_custom_merge_shape CHECK (
  (merged_into IS NULL AND merged_at IS NULL)
  OR (custom_club_id IS NOT NULL AND merged_into IS NOT NULL AND merged_at IS NOT NULL AND merged_into <> id));

-- Custom rows carry only what a member typed: a short title, an optional year, at most a few
-- platforms, a short description and an optional re-encoded cover (data URL, like note images).
ALTER TABLE public.games DROP CONSTRAINT IF EXISTS games_custom_fields;
ALTER TABLE public.games ADD CONSTRAINT games_custom_fields CHECK (
  custom_club_id IS NULL OR (
    char_length(btrim(title)) BETWEEN 1 AND 120
    AND (release_year IS NULL OR release_year BETWEEN 1950 AND 2100)
    AND (description IS NULL OR char_length(description) <= 1000)
    AND cardinality(platforms) <= 4
    AND igdb_id IS NULL
    AND (image_url IS NULL OR (char_length(image_url) <= 200000
         AND image_url ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'))));

CREATE INDEX IF NOT EXISTS games_custom_club_idx ON public.games(custom_club_id) WHERE custom_club_id IS NOT NULL;
-- One live custom game per title and club (merged rows are history and do not count).
CREATE UNIQUE INDEX IF NOT EXISTS games_custom_title_key ON public.games(custom_club_id, lower(btrim(title)))
  WHERE custom_club_id IS NOT NULL AND merged_into IS NULL;

-- ---------------------------------------------------------------- visibility helpers
-- Whether person has a personal record of game (diary, library, notes, own lists). Not exposed by
-- the API (private schema): the games policy and the reference guard call it.
CREATE OR REPLACE FUNCTION private.custom_game_history(target uuid, person uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT person IS NOT NULL AND (
   EXISTS (SELECT 1 FROM game_logs x WHERE x.user_id = person AND x.game_id = target)
   OR EXISTS (SELECT 1 FROM game_statuses x WHERE x.user_id = person AND x.game_id = target)
   OR EXISTS (SELECT 1 FROM game_progress x WHERE x.user_id = person AND x.game_id = target)
   OR EXISTS (SELECT 1 FROM game_notes x WHERE x.user_id = person AND x.game_id = target)
   OR EXISTS (SELECT 1 FROM backlogs x WHERE x.user_id = person AND x.game_id = target)
   OR EXISTS (SELECT 1 FROM completed_games x WHERE x.user_id = person AND x.game_id = target)
   OR EXISTS (SELECT 1 FROM favorite_games x WHERE x.user_id = person AND x.game_id = target)
   OR EXISTS (SELECT 1 FROM game_list_items i JOIN game_lists l ON l.id = i.list_id
              WHERE l.owner_id = person AND i.game_id = target));
$$;
REVOKE ALL ON FUNCTION private.custom_game_history(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.custom_game_history(uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------- RLS
-- Catalog rows (custom_club_id IS NULL) keep the existing rule; custom rows need membership or history.
DROP POLICY IF EXISTS custom_game_scope ON public.games;
CREATE POLICY custom_game_scope ON public.games AS RESTRICTIVE FOR SELECT TO authenticated USING (
  custom_club_id IS NULL
  OR custom_club_id = ANY ((SELECT public.my_club_ids())::uuid[])
  OR private.custom_game_history(id, (SELECT auth.uid())));

-- Another person's personal row is shown only when its game is visible to the reader (the
-- sub-select runs under the reader's RLS on games). The owner always sees their own rows.
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['game_logs', 'game_statuses', 'game_progress', 'game_notes', 'backlogs',
                          'completed_games', 'favorite_games'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS custom_game_scope ON public.%I', t);
  EXECUTE format('CREATE POLICY custom_game_scope ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING ('
                 'user_id = (SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.games g WHERE g.id = %I.game_id))', t, t);
 END LOOP;
END $$;
DROP POLICY IF EXISTS custom_game_scope ON public.game_list_items;
CREATE POLICY custom_game_scope ON public.game_list_items AS RESTRICTIVE FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.games g WHERE g.id = game_list_items.game_id));

-- ---------------------------------------------------------------- reference guard
-- Every table with a games FK runs this before a row points at a game. Catalog games pass at once.
CREATE OR REPLACE FUNCTION public.guard_custom_game_reference() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 fresh jsonb := to_jsonb(NEW);
 stale jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
 col text; target uuid; game record; person uuid;
BEGIN
 FOREACH col IN ARRAY ARRAY['game_id', 'previous_game_id'] LOOP
  CONTINUE WHEN fresh->>col IS NULL OR (stale->>col) IS NOT DISTINCT FROM (fresh->>col);
  target := (fresh->>col)::uuid;
  SELECT g.custom_club_id, g.merged_into INTO game FROM games g WHERE g.id = target;
  CONTINUE WHEN game.custom_club_id IS NULL;
  IF game.merged_into IS NOT NULL THEN
   RAISE EXCEPTION 'custom_game_merged' USING ERRCODE = 'P0001',
     HINT = 'Este jogo entrou no catálogo. Atualize a página para usar a ficha oficial.';
  END IF;
  IF TG_TABLE_NAME IN ('club_months', 'catalog_game_links') THEN
   RAISE EXCEPTION 'custom_game_scope' USING ERRCODE = '42501';
  END IF;
  IF fresh ? 'club_id' THEN
   IF (fresh->>'club_id')::uuid IS DISTINCT FROM game.custom_club_id THEN
    RAISE EXCEPTION 'custom_game_scope' USING ERRCODE = '42501', HINT = 'Este jogo personalizado é de outro clube.';
   END IF;
  ELSE
   person := CASE WHEN TG_TABLE_NAME = 'game_list_items'
                  THEN (SELECT l.owner_id FROM game_lists l WHERE l.id = (fresh->>'list_id')::uuid)
                  ELSE (fresh->>'user_id')::uuid END;
   IF NOT EXISTS (SELECT 1 FROM club_memberships m JOIN clubs c ON c.id = m.club_id
                  WHERE m.club_id = game.custom_club_id AND m.user_id = person AND m.status = 'active'
                    AND c.archived_at IS NULL)
      AND NOT private.custom_game_history(target, person) THEN
    RAISE EXCEPTION 'custom_game_scope' USING ERRCODE = '42501', HINT = 'Este jogo personalizado é de um clube do qual você não participa.';
   END IF;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;

DO $$
DECLARE r record; columns text;
BEGIN
 FOR r IN
  SELECT c.conrelid::regclass AS tbl, c.conrelid::regclass::text AS name,
         string_agg(quote_ident(a.attname), ', ') AS cols
  FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
  WHERE c.contype = 'f' AND c.confrelid = 'public.games'::regclass AND c.conrelid <> 'public.games'::regclass
  GROUP BY c.conrelid
 LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS guard_custom_game_reference ON %s', r.tbl);
  EXECUTE format('CREATE TRIGGER guard_custom_game_reference BEFORE INSERT OR UPDATE OF %s ON %s '
                 'FOR EACH ROW EXECUTE FUNCTION public.guard_custom_game_reference()', r.cols, r.tbl);
 END LOOP;
END $$;

-- ---------------------------------------------------------------- custom rows are write-protected
-- Only the functions below (which set clube.custom_game_write) create, change or delete a custom
-- row, and no path turns a catalog row into a custom one or back.
CREATE OR REPLACE FUNCTION public.protect_custom_game() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE allowed boolean := coalesce(current_setting('clube.custom_game_write', true), '') = 'on';
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.custom_club_id IS NOT NULL AND NOT allowed THEN
   RAISE EXCEPTION 'custom_game_scope' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
 END IF;
 IF TG_OP = 'DELETE' THEN
  IF OLD.custom_club_id IS NOT NULL AND NOT allowed THEN
   RAISE EXCEPTION 'custom_game_scope' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
 END IF;
 IF NEW.custom_club_id IS DISTINCT FROM OLD.custom_club_id
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR (OLD.custom_club_id IS NOT NULL AND NOT allowed)
    OR (OLD.custom_club_id IS NULL AND (NEW.merged_into IS NOT NULL OR NEW.merged_at IS NOT NULL)) THEN
  RAISE EXCEPTION 'custom_game_scope' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protect_custom_game ON public.games;
CREATE TRIGGER protect_custom_game BEFORE INSERT OR UPDATE OR DELETE ON public.games
  FOR EACH ROW EXECUTE FUNCTION public.protect_custom_game();

-- ---------------------------------------------------------------- input normalization
CREATE OR REPLACE FUNCTION private.custom_game_text(value text, max_length integer) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE clean text := nullif(btrim(regexp_replace(coalesce(value, ''), '\s+', ' ', 'g')), '');
BEGIN
 IF clean IS NOT NULL AND char_length(clean) > max_length THEN
  RAISE EXCEPTION 'custom_game_invalid' USING ERRCODE = 'P0001',
    HINT = format('Use no máximo %s caracteres.', max_length);
 END IF;
 RETURN clean;
END $$;
REVOKE ALL ON FUNCTION private.custom_game_text(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.custom_game_text(text, integer) TO authenticated, service_role;

-- The comparison key of a title: lower case, letters and digits only, single spaces.
CREATE OR REPLACE FUNCTION public.custom_game_title_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
 SELECT btrim(regexp_replace(lower(coalesce(value, '')), '[^[:alnum:]]+', ' ', 'g'));
$$;

-- ---------------------------------------------------------------- create / update / delete
-- Any active member adds a game to their club. Adding a title the club already has returns that
-- game unchanged (a second tap, or two members at once, never makes a duplicate).
CREATE OR REPLACE FUNCTION public.create_custom_game(
  target_club uuid, game_title text, game_year integer DEFAULT NULL, game_platform text DEFAULT NULL,
  game_description text DEFAULT NULL, cover text DEFAULT NULL) RETURNS public.games
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE clean_title text; clean_platform text; existing games; result games;
BEGIN
 IF target_club IS NULL OR NOT (target_club = ANY (my_club_ids())) THEN
  RAISE EXCEPTION 'club_member_required' USING ERRCODE = '42501';
 END IF;
 clean_title := private.custom_game_text(game_title, 120);
 clean_platform := private.custom_game_text(game_platform, 60);
 IF clean_title IS NULL THEN
  RAISE EXCEPTION 'custom_game_invalid' USING ERRCODE = 'P0001', HINT = 'Dê um nome ao jogo.';
 END IF;
 IF game_year IS NOT NULL AND game_year NOT BETWEEN 1950 AND 2100 THEN
  RAISE EXCEPTION 'custom_game_invalid' USING ERRCODE = 'P0001', HINT = 'Use um ano entre 1950 e 2100.';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('custom_game:' || target_club::text || ':' || lower(clean_title), 0));
 SELECT * INTO existing FROM games g
 WHERE g.custom_club_id = target_club AND g.merged_into IS NULL AND lower(btrim(g.title)) = lower(clean_title);
 IF FOUND THEN RETURN existing; END IF;
 IF NOT consume_request_limit('notes') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 PERFORM set_config('clube.custom_game_write', 'on', true);
 INSERT INTO games (title, release_year, platforms, description, image_url, custom_club_id, created_by)
 VALUES (clean_title, game_year, CASE WHEN clean_platform IS NULL THEN '{}'::text[] ELSE ARRAY[clean_platform] END,
         private.custom_game_text(game_description, 1000), nullif(btrim(coalesce(cover, '')), ''), target_club, auth.uid())
 RETURNING * INTO result;
 PERFORM set_config('clube.custom_game_write', '', true);
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (target_club, auth.uid(), 'custom_game.create', jsonb_build_object('game_id', result.id, 'title', result.title));
 RETURN result;
END $$;

-- The creator (while a member) or a club admin edits the game. cover: NULL keeps it, '' removes it.
CREATE OR REPLACE FUNCTION public.update_custom_game(
  target_game uuid, game_title text, game_year integer DEFAULT NULL, game_platform text DEFAULT NULL,
  game_description text DEFAULT NULL, cover text DEFAULT NULL) RETURNS public.games
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE game games; clean_title text; clean_platform text; result games;
BEGIN
 SELECT * INTO game FROM games g WHERE g.id = target_game AND g.custom_club_id IS NOT NULL FOR UPDATE;
 IF NOT FOUND OR NOT (game.custom_club_id = ANY (my_club_ids())) THEN
  RAISE EXCEPTION 'custom_game_not_found' USING ERRCODE = 'P0001';
 END IF;
 IF game.merged_into IS NOT NULL THEN
  RAISE EXCEPTION 'custom_game_merged' USING ERRCODE = 'P0001', HINT = 'Este jogo entrou no catálogo e não pode mais ser editado.';
 END IF;
 IF game.created_by IS DISTINCT FROM auth.uid() AND NOT (game.custom_club_id = ANY (my_club_ids(ARRAY['admin', 'owner']))) THEN
  RAISE EXCEPTION 'custom_game_edit_denied' USING ERRCODE = '42501';
 END IF;
 clean_title := private.custom_game_text(game_title, 120);
 clean_platform := private.custom_game_text(game_platform, 60);
 IF clean_title IS NULL THEN
  RAISE EXCEPTION 'custom_game_invalid' USING ERRCODE = 'P0001', HINT = 'Dê um nome ao jogo.';
 END IF;
 IF game_year IS NOT NULL AND game_year NOT BETWEEN 1950 AND 2100 THEN
  RAISE EXCEPTION 'custom_game_invalid' USING ERRCODE = 'P0001', HINT = 'Use um ano entre 1950 e 2100.';
 END IF;
 IF lower(clean_title) <> lower(btrim(game.title)) AND EXISTS (
   SELECT 1 FROM games g WHERE g.custom_club_id = game.custom_club_id AND g.merged_into IS NULL
     AND g.id <> game.id AND lower(btrim(g.title)) = lower(clean_title)) THEN
  RAISE EXCEPTION 'custom_game_invalid' USING ERRCODE = 'P0001', HINT = 'O clube já tem um jogo personalizado com esse nome.';
 END IF;
 IF NOT consume_request_limit('notes') THEN
  RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001', HINT = 'Muitas alterações em pouco tempo. Aguarde um minuto.';
 END IF;
 PERFORM set_config('clube.custom_game_write', 'on', true);
 UPDATE games g SET title = clean_title, release_year = game_year,
   platforms = CASE WHEN clean_platform IS NULL THEN '{}'::text[] ELSE ARRAY[clean_platform] END,
   description = private.custom_game_text(game_description, 1000),
   image_url = CASE WHEN cover IS NULL THEN g.image_url ELSE nullif(btrim(cover), '') END
 WHERE g.id = target_game RETURNING * INTO result;
 PERFORM set_config('clube.custom_game_write', '', true);
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (game.custom_club_id, auth.uid(), 'custom_game.update', jsonb_build_object('game_id', target_game, 'title', result.title));
 RETURN result;
END $$;

-- Every reference to a game, over every table with a games FK (so a future table is counted too)
-- and the profile backdrop ids, which have no FK.
CREATE OR REPLACE FUNCTION private.game_reference_count(target uuid) RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; total bigint := 0; n bigint;
BEGIN
 FOR r IN
  SELECT c.conrelid::regclass AS tbl, a.attname AS col
  FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
  WHERE c.contype = 'f' AND c.confrelid = 'public.games'::regclass
 LOOP
  -- Includes games.merged_into: a game that merged rows point at is referenced too.
  EXECUTE format('SELECT count(*) FROM %s WHERE %I = $1', r.tbl, r.col) INTO n USING target;
  total := total + n;
 END LOOP;
 SELECT total + count(*) INTO total FROM profiles p WHERE target = ANY (p.backdrop_game_ids);
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION private.game_reference_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.game_reference_count(uuid) TO service_role;

-- The creator or a club admin deletes a game nobody used yet; a used game stays (it is history).
CREATE OR REPLACE FUNCTION public.delete_custom_game(target_game uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE game games;
BEGIN
 SELECT * INTO game FROM games g WHERE g.id = target_game AND g.custom_club_id IS NOT NULL FOR UPDATE;
 IF NOT FOUND OR NOT (game.custom_club_id = ANY (my_club_ids())) THEN
  RAISE EXCEPTION 'custom_game_not_found' USING ERRCODE = 'P0001';
 END IF;
 IF game.created_by IS DISTINCT FROM auth.uid() AND NOT (game.custom_club_id = ANY (my_club_ids(ARRAY['admin', 'owner']))) THEN
  RAISE EXCEPTION 'custom_game_edit_denied' USING ERRCODE = '42501';
 END IF;
 IF game.merged_into IS NOT NULL OR private.game_reference_count(target_game) > 0 THEN
  RAISE EXCEPTION 'custom_game_in_use' USING ERRCODE = 'P0001',
    HINT = 'O jogo já foi usado no clube (votos, ciclo ou diário) e fica guardado como histórico.';
 END IF;
 PERFORM set_config('clube.custom_game_write', 'on', true);
 DELETE FROM games WHERE id = target_game;
 PERFORM set_config('clube.custom_game_write', '', true);
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (game.custom_club_id, auth.uid(), 'custom_game.delete', jsonb_build_object('game_id', target_game, 'title', game.title));
END $$;

REVOKE ALL ON FUNCTION public.create_custom_game(uuid, text, integer, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_custom_game(uuid, text, integer, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_custom_game(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_custom_game(uuid, text, integer, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_custom_game(uuid, text, integer, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_custom_game(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------- promotion pipeline
-- What clubs asked for, for the catalog team and jobs (service_role only: it spans every club).
-- One row per normalized title; demand = 100 per club + 20 per cycle it was the game of + 5 per
-- person who voted, logged, tracked or noted it + 1 per vote. Club ids are returned so the merge
-- can be run per custom game; club names are not.
CREATE OR REPLACE FUNCTION public.custom_game_suggestions()
RETURNS TABLE (title_key text, title text, release_year integer, platforms text[], description text,
               clubs integer, cycles integer, people integer, votes integer, demand integer,
               custom_game_ids uuid[], first_requested_at timestamptz, last_requested_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 WITH live AS (
   SELECT g.*, custom_game_title_key(g.title) AS title_key,
     (SELECT count(*) FROM club_cycles c WHERE c.game_id = g.id) AS cycle_count,
     (SELECT count(*) FROM votes v WHERE v.game_id = g.id) AS vote_count
   FROM games g WHERE g.custom_club_id IS NOT NULL AND g.merged_into IS NULL
 ), people AS (
   SELECT l.title_key, count(DISTINCT x.user_id)::integer AS people
   FROM live l JOIN (
     SELECT v.game_id, v.user_id FROM votes v
     UNION SELECT s.game_id, s.user_id FROM game_statuses s
     UNION SELECT p.game_id, p.user_id FROM game_progress p
     UNION SELECT gl.game_id, gl.user_id FROM game_logs gl
     UNION SELECT n.game_id, n.user_id FROM game_notes n
     UNION SELECT b.game_id, b.user_id FROM backlogs b) x ON x.game_id = l.id
   GROUP BY l.title_key
 ), platforms AS (
   SELECT l.title_key, array_agg(DISTINCT p ORDER BY p) AS platforms
   FROM live l, unnest(l.platforms) p GROUP BY l.title_key
 ), grouped AS (
   SELECT l.title_key,
     (array_agg(l.title ORDER BY l.created_at))[1] AS title,
     (array_agg(l.release_year ORDER BY l.created_at) FILTER (WHERE l.release_year IS NOT NULL))[1] AS release_year,
     (array_agg(l.description ORDER BY l.created_at) FILTER (WHERE l.description IS NOT NULL))[1] AS description,
     count(DISTINCT l.custom_club_id)::integer AS clubs,
     sum(l.cycle_count)::integer AS cycles,
     sum(l.vote_count)::integer AS votes,
     array_agg(l.id ORDER BY l.created_at) AS custom_game_ids,
     min(l.created_at) AS first_requested_at, max(l.created_at) AS last_requested_at
   FROM live l GROUP BY l.title_key
 )
 SELECT g.title_key, g.title, g.release_year, coalesce(pl.platforms, '{}'::text[]), g.description, g.clubs, g.cycles,
        coalesce(pe.people, 0), g.votes,
        (g.clubs * 100 + g.cycles * 20 + coalesce(pe.people, 0) * 5 + g.votes)::integer AS demand,
        g.custom_game_ids, g.first_requested_at, g.last_requested_at
 FROM grouped g LEFT JOIN people pe ON pe.title_key = g.title_key LEFT JOIN platforms pl ON pl.title_key = g.title_key
 ORDER BY demand DESC, g.first_requested_at;
$$;
REVOKE ALL ON FUNCTION public.custom_game_suggestions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.custom_game_suggestions() TO service_role;

-- Replaces a custom game with the official catalog game everywhere, in one transaction, and keeps
-- the custom row (merged_into = official) for audit. service_role only: the catalog job runs it
-- after the official game was projected into public.games (project_catalog_game).
--
-- Rows are moved, never dropped, except where a person (or club) already has the same unique row
-- for the official game; then the two describe one thing and one is kept:
--   votes, backlogs, completed_games, game_list_items: the official row stays;
--   favorite_games: the official row stays and takes the custom row's showcase position if it had none;
--   game_statuses, game_progress: the most recently updated row stays.
-- Frozen history (ranking_snapshots, cycle_progress_snapshots) never deduplicates: a clash there
-- aborts the merge (custom_game_merge_conflict) for a person to look at.
-- The table triggers (diary limits, identity guards, cycle binding, status sync) are about people
-- acting, not about an id changing, so they are switched off for the move and back on before the
-- transaction ends; other sessions never see them off (the change is transactional and the
-- tables stay write-locked until commit). FK checks stay on.
CREATE OR REPLACE FUNCTION public.merge_custom_game(custom_game uuid, official_game uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 custom games; official games; r record; n bigint; moved jsonb := '{}'::jsonb; merged bigint := 0;
 disabled text[] := '{}'; trigger_name text; fav record;
BEGIN
 IF custom_game IS NULL OR official_game IS NULL OR custom_game = official_game THEN
  RAISE EXCEPTION 'custom_game_invalid' USING ERRCODE = 'P0001';
 END IF;
 -- Lock in id order so two merges never deadlock on the same pair.
 PERFORM 1 FROM games WHERE id IN (custom_game, official_game) ORDER BY id FOR UPDATE;
 SELECT * INTO custom FROM games WHERE id = custom_game;
 SELECT * INTO official FROM games WHERE id = official_game;
 IF custom.id IS NULL OR custom.custom_club_id IS NULL OR official.id IS NULL THEN
  RAISE EXCEPTION 'custom_game_not_found' USING ERRCODE = 'P0001';
 END IF;
 IF custom.merged_into IS NOT NULL THEN
  IF custom.merged_into = official_game THEN
   RETURN jsonb_build_object('custom_game', custom_game, 'official_game', official_game, 'already_merged', true);
  END IF;
  RAISE EXCEPTION 'custom_game_merged' USING ERRCODE = 'P0001';
 END IF;
 IF official.custom_club_id IS NOT NULL THEN
  RAISE EXCEPTION 'custom_game_invalid' USING ERRCODE = 'P0001', HINT = 'The target must be a catalog game.';
 END IF;
 IF EXISTS (SELECT 1 FROM ranking_snapshots a JOIN ranking_snapshots b
              ON b.club_id = a.club_id AND b.voting_month = a.voting_month AND b.game_id = official_game
            WHERE a.game_id = custom_game)
    OR EXISTS (SELECT 1 FROM cycle_progress_snapshots a JOIN cycle_progress_snapshots b
              ON b.club_id = a.club_id AND b.cycle_month = a.cycle_month AND b.user_id = a.user_id AND b.game_id = official_game
            WHERE a.game_id = custom_game) THEN
  RAISE EXCEPTION 'custom_game_merge_conflict' USING ERRCODE = 'P0001',
    HINT = 'A frozen ranking or progress snapshot has both games.';
 END IF;

 -- Switch off the user triggers of every referencing table (restored below).
 FOR r IN
  SELECT DISTINCT t.tgrelid::regclass AS tbl, t.tgname
  FROM pg_trigger t
  WHERE NOT t.tgisinternal AND t.tgenabled = 'O'
    AND t.tgrelid IN (SELECT c.conrelid FROM pg_constraint c
                      WHERE c.contype = 'f' AND c.confrelid = 'public.games'::regclass
                        AND c.conrelid <> 'public.games'::regclass)
 LOOP
  EXECUTE format('ALTER TABLE %s DISABLE TRIGGER %I', r.tbl, r.tgname);
  disabled := disabled || format('%s|%s', r.tbl, r.tgname);
 END LOOP;

 -- Duplicates: one person (or club) with the same unique row for both games.
 DELETE FROM votes c USING votes o
 WHERE c.game_id = custom_game AND o.game_id = official_game
   AND o.club_id = c.club_id AND o.user_id = c.user_id AND o.vote_month = c.vote_month;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM backlogs c USING backlogs o WHERE c.game_id = custom_game AND o.game_id = official_game AND o.user_id = c.user_id;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM completed_games c USING completed_games o WHERE c.game_id = custom_game AND o.game_id = official_game AND o.user_id = c.user_id;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM game_list_items c USING game_list_items o WHERE c.game_id = custom_game AND o.game_id = official_game AND o.list_id = c.list_id;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 FOR fav IN
  DELETE FROM favorite_games c USING favorite_games o
  WHERE c.game_id = custom_game AND o.game_id = official_game AND o.user_id = c.user_id
  RETURNING c.user_id, c.position
 LOOP
  merged := merged + 1;
  IF fav.position IS NOT NULL THEN
   UPDATE favorite_games SET position = fav.position
   WHERE user_id = fav.user_id AND game_id = official_game AND position IS NULL;
  END IF;
 END LOOP;
 DELETE FROM game_statuses o USING game_statuses c
 WHERE o.game_id = official_game AND c.game_id = custom_game AND o.user_id = c.user_id AND c.updated_at > o.updated_at;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM game_statuses c USING game_statuses o
 WHERE c.game_id = custom_game AND o.game_id = official_game AND o.user_id = c.user_id;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM game_progress o USING game_progress c
 WHERE o.game_id = official_game AND c.game_id = custom_game AND o.user_id = c.user_id AND c.updated_at > o.updated_at;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;
 DELETE FROM game_progress c USING game_progress o
 WHERE c.game_id = custom_game AND o.game_id = official_game AND o.user_id = c.user_id;
 GET DIAGNOSTICS n = ROW_COUNT; merged := merged + n;

 -- Move every reference, over every games FK (a future table is covered too).
 FOR r IN
  SELECT c.conrelid::regclass AS tbl, c.conrelid::regclass::text AS name, a.attname AS col
  FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
  WHERE c.contype = 'f' AND c.confrelid = 'public.games'::regclass AND c.conrelid <> 'public.games'::regclass
  ORDER BY 2, 3
 LOOP
  EXECUTE format('UPDATE %s SET %I = $2 WHERE %I = $1', r.tbl, r.col, r.col) USING custom_game, official_game;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN moved := moved || jsonb_build_object(r.name || '.' || r.col, n); END IF;
 END LOOP;

 FOREACH trigger_name IN ARRAY disabled LOOP
  EXECUTE format('ALTER TABLE %s ENABLE TRIGGER %I', split_part(trigger_name, '|', 1), split_part(trigger_name, '|', 2));
 END LOOP;

 -- References without an FK: undo records of the cycle, notification payloads, profile backdrops.
 UPDATE club_cycle_changes SET before_cycle = jsonb_set(before_cycle, '{game_id}', to_jsonb(official_game))
 WHERE club_id = custom.custom_club_id AND before_cycle->>'game_id' = custom_game::text;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n > 0 THEN moved := moved || jsonb_build_object('club_cycle_changes.before_cycle', n); END IF;
 UPDATE club_cycle_changes SET after_cycle = jsonb_set(after_cycle, '{game_id}', to_jsonb(official_game))
 WHERE club_id = custom.custom_club_id AND after_cycle->>'game_id' = custom_game::text;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n > 0 THEN moved := moved || jsonb_build_object('club_cycle_changes.after_cycle', n); END IF;
 UPDATE notification_outbox SET payload = jsonb_set(payload, '{game_id}', to_jsonb(official_game))
 WHERE club_id = custom.custom_club_id AND payload->>'game_id' = custom_game::text;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n > 0 THEN moved := moved || jsonb_build_object('notification_outbox.payload', n); END IF;
 UPDATE user_notifications SET payload = jsonb_set(payload, '{game_id}', to_jsonb(official_game))
 WHERE club_id = custom.custom_club_id AND payload->>'game_id' = custom_game::text;
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n > 0 THEN moved := moved || jsonb_build_object('user_notifications.payload', n); END IF;
 UPDATE profiles SET backdrop_game_ids = array_replace(backdrop_game_ids, custom_game, official_game)
 WHERE custom_game = ANY (backdrop_game_ids);
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n > 0 THEN moved := moved || jsonb_build_object('profiles.backdrop_game_ids', n); END IF;

 PERFORM set_config('clube.custom_game_write', 'on', true);
 UPDATE games SET merged_into = official_game, merged_at = now() WHERE id = custom_game;
 PERFORM set_config('clube.custom_game_write', '', true);
 INSERT INTO club_audit_events (club_id, actor_id, action, payload)
 VALUES (custom.custom_club_id, NULL, 'custom_game.merge',
         jsonb_build_object('game_id', custom_game, 'official_game_id', official_game, 'title', custom.title));
 RETURN jsonb_build_object('custom_game', custom_game, 'official_game', official_game,
                           'moved', moved, 'deduplicated', merged, 'remaining', private.game_reference_count(custom_game));
END $$;
REVOKE ALL ON FUNCTION public.merge_custom_game(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_custom_game(uuid, uuid) TO service_role;

COMMIT;
