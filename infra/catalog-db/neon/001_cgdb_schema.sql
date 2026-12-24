CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE SCHEMA IF NOT EXISTS cgdb;
REVOKE ALL ON SCHEMA cgdb FROM PUBLIC;

CREATE TABLE IF NOT EXISTS cgdb.catalog_index (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}',
  popularity numeric NOT NULL DEFAULT 0,
  demand integer NOT NULL DEFAULT 0,
  priority numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_title_search ON cgdb.catalog_index USING gin (title extensions.gin_trgm_ops);

CREATE TABLE IF NOT EXISTS cgdb.external_game_ids (
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id),
  provider text NOT NULL,
  external_id text NOT NULL,
  source_url text,
  PRIMARY KEY (provider, external_id)
);
CREATE INDEX IF NOT EXISTS external_game_ids_game ON cgdb.external_game_ids(game_id);
CREATE INDEX IF NOT EXISTS external_game_ids_lookup ON cgdb.external_game_ids(external_id);

CREATE TABLE IF NOT EXISTS cgdb.catalog_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL UNIQUE REFERENCES cgdb.catalog_index(id),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','researching','candidate_ready','reviewing','manual_review','published','retryable_failure','rejected')),
  attempts integer NOT NULL DEFAULT 0,
  lease_owner uuid,
  lease_until timestamptz,
  available_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_jobs_claim ON cgdb.catalog_jobs(state, available_at, lease_until);

CREATE TABLE IF NOT EXISTS cgdb.catalog_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES cgdb.catalog_jobs(id),
  payload jsonb NOT NULL,
  review jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  human_decision text CHECK (human_decision IN ('approved','rejected')),
  human_decided_at timestamptz,
  human_decided_by text,
  human_notes text
);

CREATE TABLE IF NOT EXISTS cgdb.published_games (
  id uuid PRIMARY KEY REFERENCES cgdb.catalog_index(id),
  payload jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  published_at timestamptz NOT NULL DEFAULT now(),
  listed boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS cgdb.catalog_versions (
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id),
  revision integer NOT NULL,
  payload jsonb NOT NULL,
  evidence jsonb NOT NULL,
  candidate_id uuid NOT NULL REFERENCES cgdb.catalog_candidates(id),
  published_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, revision)
);

CREATE TABLE IF NOT EXISTS cgdb.media_manifests (
  object_key text PRIMARY KEY,
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id),
  sha256 text NOT NULL,
  bytes bigint NOT NULL CHECK (bytes > 0),
  mime text NOT NULL,
  source_url text NOT NULL,
  license text NOT NULL,
  status text NOT NULL CHECK (status IN ('active','removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  rights_url text,
  attribution text
);

CREATE TABLE IF NOT EXISTS cgdb.catalog_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  requester uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE TABLE IF NOT EXISTS cgdb.catalog_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  game_id uuid REFERENCES cgdb.catalog_index(id),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cgdb.catalog_cohorts (
  id text PRIMARY KEY,
  label text NOT NULL,
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS cgdb.catalog_cohort_games (
  cohort_id text NOT NULL REFERENCES cgdb.catalog_cohorts(id) ON DELETE CASCADE,
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position > 0),
  enabled boolean NOT NULL DEFAULT true,
  PRIMARY KEY (cohort_id, game_id),
  UNIQUE (cohort_id, position)
);

CREATE TABLE IF NOT EXISTS cgdb.catalog_editorial_records (
  game_id uuid PRIMARY KEY REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  schema_version integer NOT NULL DEFAULT 4 CHECK (schema_version >= 4),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cgdb.game_names (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 300),
  locale text,
  kind text NOT NULL CHECK (kind IN ('canonical','localized','alias')),
  is_preferred boolean NOT NULL DEFAULT false,
  UNIQUE (game_id, name, locale, kind)
);
CREATE TABLE IF NOT EXISTS cgdb.game_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  release_date date,
  date_precision text NOT NULL CHECK (date_precision IN ('day','month','year','unknown')),
  platform text,
  region text,
  release_kind text NOT NULL CHECK (release_kind IN ('early_access','full','port','rerelease','unknown')),
  release_status text NOT NULL CHECK (release_status IN ('announced','released','cancelled','unknown')),
  UNIQUE (game_id, release_date, date_precision, platform, region, release_kind)
);
CREATE TABLE IF NOT EXISTS cgdb.catalog_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 300)
);
CREATE TABLE IF NOT EXISTS cgdb.game_company_roles (
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES cgdb.catalog_companies(id),
  role text NOT NULL CHECK (role IN ('developer','publisher','porting','support')),
  PRIMARY KEY (game_id, company_id, role)
);
CREATE TABLE IF NOT EXISTS cgdb.game_relations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  related_game_id uuid REFERENCES cgdb.catalog_index(id),
  related_external_ref text,
  relation text NOT NULL CHECK (relation IN ('dlc','expansion','remake_of','remaster_of','edition_of','bundle_of','sequel_to','prequel_to','collection_member')),
  CHECK ((related_game_id IS NULL) <> (related_external_ref IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS game_relations_external_unique
  ON cgdb.game_relations(game_id, relation, related_external_ref) WHERE related_external_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS game_relations_internal_unique
  ON cgdb.game_relations(game_id, relation, related_game_id) WHERE related_game_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS cgdb.game_classifications (
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  kind text NOT NULL CONSTRAINT game_classifications_kind_check CHECK (kind IN ('genre','theme','game_mode','player_mode','perspective','platform','age_rating','original_language','supported_language','accessibility','crossplay','cross_save','system_requirement','official_website','store')),
  value text NOT NULL CHECK (length(value) BETWEEN 1 AND 2000),
  qualifier jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (game_id, kind, value)
);
CREATE TABLE IF NOT EXISTS cgdb.duration_estimates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('hasty','normal','completionist')),
  hours numeric NOT NULL CHECK (hours >= 0 AND hours <= 100000),
  low_hours numeric CHECK (low_hours >= 0),
  high_hours numeric CHECK (high_hours >= low_hours),
  sample_size integer CHECK (sample_size >= 0),
  platform text,
  edition text,
  as_of date NOT NULL,
  source_url text NOT NULL,
  confidence numeric NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  UNIQUE (game_id, category, source_url, platform, edition)
);
CREATE TABLE IF NOT EXISTS cgdb.field_assertions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  field_path text NOT NULL CHECK (length(field_path) BETWEEN 1 AND 500),
  value jsonb NOT NULL,
  source_url text NOT NULL,
  source_name text NOT NULL,
  source_license text NOT NULL,
  source_revision text,
  retrieved_at timestamptz NOT NULL,
  confidence numeric NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  status text NOT NULL DEFAULT 'accepted' CHECK (status IN ('candidate','accepted','rejected','superseded')),
  candidate_id uuid REFERENCES cgdb.catalog_candidates(id),
  UNIQUE (game_id, field_path, source_url, retrieved_at)
);
CREATE INDEX IF NOT EXISTS field_assertions_game_field ON cgdb.field_assertions(game_id, field_path, status);
CREATE TABLE IF NOT EXISTS cgdb.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('cover','gameplay','cutscene','interface','concept_art','key_art','fallback')),
  source_url text NOT NULL,
  source_provider text NOT NULL,
  official boolean NOT NULL DEFAULT false,
  independence_basis text NOT NULL CHECK (length(independence_basis) BETWEEN 3 AND 1000),
  rights_status text NOT NULL CHECK (rights_status IN ('unreviewed','allowed','denied','needs_permission')),
  rights_url text,
  license text,
  attribution text,
  owned_object_key text REFERENCES cgdb.media_manifests(object_key),
  width integer CHECK (width > 0),
  height integer CHECK (height > 0),
  sha256 text,
  perceptual_hash text,
  spoiler boolean NOT NULL DEFAULT false,
  focal_x numeric CHECK (focal_x BETWEEN 0 AND 1),
  focal_y numeric CHECK (focal_y BETWEEN 0 AND 1),
  sort_order integer NOT NULL DEFAULT 0,
  state text NOT NULL DEFAULT 'candidate' CHECK (state IN ('candidate','approved','published','removed')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  preview_url text,
  UNIQUE (game_id, source_url)
);
CREATE INDEX IF NOT EXISTS media_assets_game_state ON cgdb.media_assets(game_id, state, role, sort_order);
CREATE TABLE IF NOT EXISTS cgdb.video_embeds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('youtube','vimeo','other')),
  external_id text NOT NULL,
  source_url text NOT NULL,
  channel_name text,
  channel_id text,
  kind text NOT NULL CHECK (kind IN ('official_trailer','launch_trailer','official_gameplay','representative')),
  official boolean NOT NULL DEFAULT false,
  embeddable boolean NOT NULL DEFAULT false,
  language text,
  state text NOT NULL DEFAULT 'candidate' CHECK (state IN ('candidate','approved','published','unavailable')),
  last_verified_at timestamptz,
  UNIQUE (provider, external_id, game_id)
);

CREATE TABLE IF NOT EXISTS cgdb.catalog_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  game_id uuid REFERENCES cgdb.catalog_index(id) ON DELETE SET NULL,
  actor text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_events_kind_created ON cgdb.catalog_events(kind, created_at DESC);

CREATE TABLE IF NOT EXISTS cgdb.catalog_demand (
  game_id uuid NOT NULL REFERENCES cgdb.catalog_index(id) ON DELETE CASCADE,
  requester uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, requester)
);

CREATE TABLE IF NOT EXISTS cgdb.production_game_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_id uuid NOT NULL,
  game_id uuid NOT NULL,
  previous_game jsonb NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT now(),
  reverted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS production_game_links_active
  ON cgdb.production_game_links(game_id) WHERE reverted_at IS NULL;

DO $$ BEGIN CREATE ROLE catalog_reader NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE catalog_app NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE catalog_publisher NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE catalog_web NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT CONNECTION LIMIT 40; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
DECLARE
  web pg_roles%ROWTYPE;
  memberships text;
BEGIN
  SELECT * INTO STRICT web FROM pg_roles WHERE rolname = 'catalog_web';
  IF web.rolsuper OR web.rolreplication OR web.rolbypassrls THEN
    RAISE EXCEPTION 'catalog_web must be NOSUPERUSER NOREPLICATION NOBYPASSRLS: create it with CREATE ROLE in SQL, never in the Neon console, which adds neon_superuser';
  END IF;
  SELECT string_agg(r.rolname, ', ' ORDER BY r.rolname) INTO memberships
  FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid
  WHERE m.member = web.oid AND r.rolname <> 'catalog_app';
  IF memberships IS NOT NULL THEN
    RAISE EXCEPTION 'catalog_web may belong to catalog_app only, it also belongs to: % (REVOKE them first)', memberships;
  END IF;
  IF web.rolcreatedb OR web.rolcreaterole OR NOT web.rolinherit OR web.rolconnlimit <> 40 THEN
    ALTER ROLE catalog_web NOCREATEDB NOCREATEROLE INHERIT CONNECTION LIMIT 40;
  END IF;
END $$;
GRANT catalog_reader TO catalog_app;
GRANT catalog_app TO catalog_web;
GRANT catalog_publisher TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
ALTER ROLE catalog_web SET search_path = cgdb, extensions;
ALTER ROLE catalog_web SET statement_timeout = '5s';
ALTER ROLE catalog_web SET idle_in_transaction_session_timeout = '10s';

REVOKE ALL ON ALL TABLES IN SCHEMA cgdb FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA cgdb FROM PUBLIC;
REVOKE ALL ON ALL ROUTINES IN SCHEMA cgdb FROM PUBLIC;

GRANT USAGE ON SCHEMA cgdb TO catalog_reader, catalog_app, catalog_publisher;
GRANT USAGE ON SCHEMA extensions TO catalog_reader;
GRANT SELECT ON cgdb.catalog_index, cgdb.published_games, cgdb.external_game_ids TO catalog_reader;
GRANT SELECT ON cgdb.catalog_jobs TO catalog_app;
GRANT INSERT (game_id) ON cgdb.catalog_jobs TO catalog_app;
GRANT UPDATE (demand) ON cgdb.catalog_index TO catalog_app;
GRANT SELECT, INSERT ON cgdb.catalog_demand TO catalog_app;
GRANT SELECT (catalog_id, game_id, previous_game, reverted_at) ON cgdb.production_game_links TO catalog_app;

GRANT SELECT ON cgdb.catalog_index, cgdb.catalog_jobs, cgdb.catalog_candidates, cgdb.published_games,
  cgdb.catalog_versions, cgdb.media_manifests, cgdb.external_game_ids TO catalog_publisher;
GRANT INSERT ON cgdb.catalog_index, cgdb.external_game_ids, cgdb.catalog_versions, cgdb.published_games TO catalog_publisher;
GRANT UPDATE (title, aliases, popularity, priority) ON cgdb.catalog_index TO catalog_publisher;
GRANT UPDATE (game_id, source_url) ON cgdb.external_game_ids TO catalog_publisher;
GRANT UPDATE (state, updated_at) ON cgdb.catalog_jobs TO catalog_publisher;
GRANT UPDATE (payload, revision, published_at, listed) ON cgdb.published_games TO catalog_publisher;
GRANT SELECT ON cgdb.catalog_editorial_records, cgdb.game_names, cgdb.game_releases, cgdb.catalog_companies,
  cgdb.game_company_roles, cgdb.game_relations, cgdb.game_classifications, cgdb.duration_estimates,
  cgdb.field_assertions, cgdb.media_assets, cgdb.video_embeds TO catalog_publisher;
GRANT INSERT, UPDATE, DELETE ON cgdb.catalog_editorial_records, cgdb.game_names, cgdb.game_releases, cgdb.catalog_companies,
  cgdb.game_company_roles, cgdb.game_relations, cgdb.game_classifications, cgdb.duration_estimates,
  cgdb.field_assertions, cgdb.media_assets, cgdb.video_embeds TO catalog_publisher;
GRANT INSERT ON cgdb.catalog_events TO catalog_publisher;
