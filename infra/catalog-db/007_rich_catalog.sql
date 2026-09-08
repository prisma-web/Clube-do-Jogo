BEGIN;

CREATE TABLE IF NOT EXISTS catalog_cohorts (
  id text PRIMARY KEY,
  label text NOT NULL,
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS catalog_cohort_games (
  cohort_id text NOT NULL REFERENCES catalog_cohorts(id) ON DELETE CASCADE,
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK(position > 0),
  enabled boolean NOT NULL DEFAULT true,
  PRIMARY KEY(cohort_id, game_id),
  UNIQUE(cohort_id, position)
);

CREATE TABLE IF NOT EXISTS catalog_editorial_records (
  game_id uuid PRIMARY KEY REFERENCES catalog_index(id) ON DELETE CASCADE,
  schema_version integer NOT NULL DEFAULT 4 CHECK(schema_version >= 4),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  revision integer NOT NULL DEFAULT 1 CHECK(revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE catalog_candidates ADD COLUMN IF NOT EXISTS human_decision text CHECK(human_decision IN ('approved','rejected'));
ALTER TABLE catalog_candidates ADD COLUMN IF NOT EXISTS human_decided_at timestamptz;
ALTER TABLE catalog_candidates ADD COLUMN IF NOT EXISTS human_decided_by text;
ALTER TABLE catalog_candidates ADD COLUMN IF NOT EXISTS human_notes text;
CREATE TABLE IF NOT EXISTS game_names (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 300),
  locale text,
  kind text NOT NULL CHECK(kind IN ('canonical','localized','alias')),
  is_preferred boolean NOT NULL DEFAULT false,
  UNIQUE(game_id, name, locale, kind)
);
CREATE TABLE IF NOT EXISTS game_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  release_date date,
  date_precision text NOT NULL CHECK(date_precision IN ('day','month','year','unknown')),
  platform text,
  region text,
  release_kind text NOT NULL CHECK(release_kind IN ('early_access','full','port','rerelease','unknown')),
  release_status text NOT NULL CHECK(release_status IN ('announced','released','cancelled','unknown')),
  UNIQUE(game_id, release_date, date_precision, platform, region, release_kind)
);
CREATE TABLE IF NOT EXISTS catalog_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK(length(name) BETWEEN 1 AND 300)
);
CREATE TABLE IF NOT EXISTS game_company_roles (
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES catalog_companies(id),
  role text NOT NULL CHECK(role IN ('developer','publisher','porting','support')),
  PRIMARY KEY(game_id, company_id, role)
);
CREATE TABLE IF NOT EXISTS game_relations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  related_game_id uuid REFERENCES catalog_index(id),
  related_external_ref text,
  relation text NOT NULL CHECK(relation IN ('dlc','expansion','remake_of','remaster_of','edition_of','bundle_of','sequel_to','prequel_to','collection_member')),
  CHECK((related_game_id IS NULL) <> (related_external_ref IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS game_relations_external_unique
  ON game_relations(game_id, relation, related_external_ref) WHERE related_external_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS game_relations_internal_unique
  ON game_relations(game_id, relation, related_game_id) WHERE related_game_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS game_classifications (
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('genre','theme','game_mode','player_mode','perspective','platform','age_rating','original_language','supported_language','accessibility','crossplay','cross_save','system_requirement','official_website','store')),
  value text NOT NULL CHECK(length(value) BETWEEN 1 AND 2000),
  qualifier jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY(game_id, kind, value)
);
CREATE TABLE IF NOT EXISTS duration_estimates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  category text NOT NULL CHECK(category IN ('hasty','normal','completionist')),
  hours numeric NOT NULL CHECK(hours >= 0 AND hours <= 100000),
  low_hours numeric CHECK(low_hours >= 0),
  high_hours numeric CHECK(high_hours >= low_hours),
  sample_size integer CHECK(sample_size >= 0),
  platform text,
  edition text,
  as_of date NOT NULL,
  source_url text NOT NULL,
  confidence numeric NOT NULL CHECK(confidence BETWEEN 0 AND 1),
  UNIQUE(game_id, category, source_url, platform, edition)
);
CREATE TABLE IF NOT EXISTS field_assertions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  field_path text NOT NULL CHECK(length(field_path) BETWEEN 1 AND 500),
  value jsonb NOT NULL,
  source_url text NOT NULL,
  source_name text NOT NULL,
  source_license text NOT NULL,
  source_revision text,
  retrieved_at timestamptz NOT NULL,
  confidence numeric NOT NULL CHECK(confidence BETWEEN 0 AND 1),
  status text NOT NULL DEFAULT 'accepted' CHECK(status IN ('candidate','accepted','rejected','superseded')),
  candidate_id uuid REFERENCES catalog_candidates(id),
  UNIQUE(game_id, field_path, source_url, retrieved_at)
);
CREATE INDEX IF NOT EXISTS field_assertions_game_field ON field_assertions(game_id, field_path, status);

CREATE TABLE IF NOT EXISTS media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  role text NOT NULL CHECK(role IN ('cover','gameplay','cutscene','interface','concept_art','key_art','fallback')),
  source_url text NOT NULL,
  source_provider text NOT NULL,
  official boolean NOT NULL DEFAULT false,
  independence_basis text NOT NULL CHECK(length(independence_basis) BETWEEN 3 AND 1000),
  rights_status text NOT NULL CHECK(rights_status IN ('unreviewed','allowed','denied','needs_permission')),
  rights_url text,
  license text,
  attribution text,
  owned_object_key text REFERENCES media_manifests(object_key),
  width integer CHECK(width > 0),
  height integer CHECK(height > 0),
  sha256 text,
  perceptual_hash text,
  spoiler boolean NOT NULL DEFAULT false,
  focal_x numeric CHECK(focal_x BETWEEN 0 AND 1),
  focal_y numeric CHECK(focal_y BETWEEN 0 AND 1),
  sort_order integer NOT NULL DEFAULT 0,
  state text NOT NULL DEFAULT 'candidate' CHECK(state IN ('candidate','approved','published','removed')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(game_id, source_url)
);
CREATE INDEX IF NOT EXISTS media_assets_game_state ON media_assets(game_id, state, role, sort_order);
CREATE TABLE IF NOT EXISTS video_embeds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK(provider IN ('youtube','vimeo','other')),
  external_id text NOT NULL,
  source_url text NOT NULL,
  channel_name text,
  channel_id text,
  kind text NOT NULL CHECK(kind IN ('official_trailer','launch_trailer','official_gameplay','representative')),
  official boolean NOT NULL DEFAULT false,
  embeddable boolean NOT NULL DEFAULT false,
  language text,
  state text NOT NULL DEFAULT 'candidate' CHECK(state IN ('candidate','approved','published','unavailable')),
  last_verified_at timestamptz,
  UNIQUE(provider, external_id, game_id)
);

CREATE TABLE IF NOT EXISTS source_policies (
  host text PRIMARY KEY,
  label text NOT NULL,
  access_mode text NOT NULL CHECK(access_mode IN ('api','dump','manual','embed_only','blocked')),
  commercial_status text NOT NULL CHECK(commercial_status IN ('allowed','conditional','blocked','unknown')),
  normalized_storage boolean NOT NULL DEFAULT false,
  raw_storage boolean NOT NULL DEFAULT false,
  media_storage boolean NOT NULL DEFAULT false,
  attribution_required boolean NOT NULL DEFAULT false,
  policy_url text NOT NULL,
  notes text NOT NULL DEFAULT '',
  reviewed_at date NOT NULL,
  enabled boolean NOT NULL DEFAULT true
);
INSERT INTO source_policies(host,label,access_mode,commercial_status,normalized_storage,raw_storage,media_storage,attribution_required,policy_url,notes,reviewed_at,enabled) VALUES
 ('www.wikidata.org','Wikidata','api','allowed',true,true,false,false,'https://www.wikidata.org/wiki/Wikidata:Licensing','Structured data is CC0.','2026-09-08',true),
 ('en.wikipedia.org','Wikipedia (EN)','api','conditional',true,false,false,true,'https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use','Evidence only; write original prose.','2026-09-08',true),
 ('pt.wikipedia.org','Wikipedia (PT)','api','conditional',true,false,false,true,'https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use','Evidence only; write original prose.','2026-09-08',true),
 ('commons.wikimedia.org','Wikimedia Commons','api','conditional',true,false,true,true,'https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia','Review every file license.','2026-09-08',true),
 ('www.youtube.com','YouTube','embed_only','conditional',true,false,false,true,'https://developers.google.com/youtube/terms/developer-policies','Store video ID and refresh metadata; never download video.','2026-09-08',true),
 ('youtu.be','YouTube short links','embed_only','conditional',true,false,false,true,'https://developers.google.com/youtube/terms/developer-policies','Resolve to YouTube ID.','2026-09-08',true),
 ('api.igdb.com','IGDB','blocked','blocked',false,false,false,false,'https://api-docs.igdb.com/','Explicitly excluded by product decision.','2026-09-08',false),
 ('images.igdb.com','IGDB Images','blocked','blocked',false,false,false,false,'https://api-docs.igdb.com/','Never source media from IGDB.','2026-09-08',false),
 ('rawg.io','RAWG','blocked','blocked',false,false,false,false,'https://rawg.io/tos_api','Never source media or records from RAWG.','2026-09-08',false),
 ('media.rawg.io','RAWG Images','blocked','blocked',false,false,false,false,'https://rawg.io/tos_api','Never source media from RAWG.','2026-09-08',false)
ON CONFLICT(host) DO UPDATE SET label=EXCLUDED.label,access_mode=EXCLUDED.access_mode,commercial_status=EXCLUDED.commercial_status,normalized_storage=EXCLUDED.normalized_storage,raw_storage=EXCLUDED.raw_storage,media_storage=EXCLUDED.media_storage,attribution_required=EXCLUDED.attribution_required,policy_url=EXCLUDED.policy_url,notes=EXCLUDED.notes,reviewed_at=EXCLUDED.reviewed_at,enabled=EXCLUDED.enabled;

CREATE TABLE IF NOT EXISTS source_fetches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid REFERENCES catalog_index(id) ON DELETE SET NULL,
  host text NOT NULL REFERENCES source_policies(host),
  url text NOT NULL,
  status text NOT NULL CHECK(status IN ('started','succeeded','failed','rate_limited','blocked')),
  http_status integer,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE TABLE IF NOT EXISTS agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid REFERENCES catalog_jobs(id) ON DELETE SET NULL,
  candidate_id uuid REFERENCES catalog_candidates(id) ON DELETE SET NULL,
  phase text NOT NULL CHECK(phase IN ('research','adversarial_review')),
  provider text NOT NULL DEFAULT 'codex_cli',
  model text NOT NULL,
  reasoning_effort text NOT NULL,
  prompt_version text NOT NULL,
  prompt_sha256 text NOT NULL,
  cli_version text,
  status text NOT NULL CHECK(status IN ('running','succeeded','failed','cancelled')),
  input_tokens bigint,
  cached_input_tokens bigint,
  output_tokens bigint,
  duration_ms bigint,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS agent_runs_job_started ON agent_runs(job_id, started_at DESC);
CREATE TABLE IF NOT EXISTS worker_controls (
  worker text PRIMARY KEY CHECK(worker IN ('research','publisher')),
  paused boolean NOT NULL DEFAULT false,
  reason text,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO worker_controls(worker) VALUES('research'),('publisher') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS catalog_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  game_id uuid REFERENCES catalog_index(id) ON DELETE SET NULL,
  actor text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_events_kind_created ON catalog_events(kind, created_at DESC);

CREATE OR REPLACE VIEW catalog_daily_metrics AS
SELECT day::date,
  count(*) FILTER (WHERE kind='identity_added') AS backlog_added,
  count(*) FILTER (WHERE kind='candidate_created') AS researched,
  count(*) FILTER (WHERE kind='published') AS published,
  count(*) FILTER (WHERE kind='job_failed') AS failed,
  count(*) FILTER (WHERE kind='manual_edit') AS manual_edits,
  (SELECT count(*) FROM source_fetches sf WHERE sf.started_at >= day AND sf.started_at < day + interval '1 day') AS source_fetches
FROM generate_series(current_date - 29, current_date, interval '1 day') day
LEFT JOIN catalog_events e ON e.created_at >= day AND e.created_at < day + interval '1 day'
GROUP BY day ORDER BY day;

COMMIT;
