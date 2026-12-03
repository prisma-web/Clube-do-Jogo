BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE TABLE IF NOT EXISTS catalog_index (
 id uuid PRIMARY KEY, title text NOT NULL, aliases text[] NOT NULL DEFAULT '{}',
 popularity numeric NOT NULL DEFAULT 0, demand integer NOT NULL DEFAULT 0,
 priority numeric NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_title_search ON catalog_index USING gin(title gin_trgm_ops);
CREATE TABLE IF NOT EXISTS external_game_ids (
 game_id uuid NOT NULL REFERENCES catalog_index(id), provider text NOT NULL, external_id text NOT NULL,
 source_url text, PRIMARY KEY(provider, external_id)
);
CREATE TABLE IF NOT EXISTS catalog_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), game_id uuid NOT NULL UNIQUE REFERENCES catalog_index(id),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','researching','candidate_ready','reviewing','manual_review','published','retryable_failure','rejected')),
 attempts integer NOT NULL DEFAULT 0, lease_owner uuid, lease_until timestamptz,
 available_at timestamptz NOT NULL DEFAULT now(), last_error text, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_jobs_claim ON catalog_jobs(state, available_at, lease_until);
CREATE TABLE IF NOT EXISTS catalog_candidates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES catalog_jobs(id),
 payload jsonb NOT NULL, review jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS published_games (
 id uuid PRIMARY KEY REFERENCES catalog_index(id), payload jsonb NOT NULL,
 revision integer NOT NULL DEFAULT 1, published_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS catalog_versions (
 game_id uuid NOT NULL REFERENCES catalog_index(id), revision integer NOT NULL,
 payload jsonb NOT NULL, evidence jsonb NOT NULL, candidate_id uuid NOT NULL REFERENCES catalog_candidates(id),
 published_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(game_id, revision)
);
CREATE TABLE IF NOT EXISTS media_manifests (
 object_key text PRIMARY KEY, game_id uuid NOT NULL REFERENCES catalog_index(id),
 sha256 text NOT NULL, bytes bigint NOT NULL CHECK(bytes>0), mime text NOT NULL,
 source_url text NOT NULL, license text NOT NULL, status text NOT NULL CHECK(status IN ('active','removed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS catalog_suggestions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL CHECK(length(title) BETWEEN 2 AND 120),
 requester uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz
);
COMMIT;
