BEGIN;
ALTER TABLE media_manifests ADD COLUMN IF NOT EXISTS rights_url text;
ALTER TABLE media_manifests ADD COLUMN IF NOT EXISTS attribution text;
CREATE TABLE IF NOT EXISTS catalog_audit_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),action text NOT NULL,game_id uuid REFERENCES catalog_index(id),payload jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON catalog_audit_events FROM catalog_researcher,catalog_reader;
COMMIT;
