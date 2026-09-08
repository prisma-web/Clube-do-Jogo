BEGIN;
DO $$ BEGIN CREATE ROLE catalog_researcher NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE catalog_reader NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT USAGE ON SCHEMA public TO catalog_researcher,catalog_reader;
GRANT SELECT ON catalog_index TO catalog_researcher,catalog_reader;
GRANT SELECT,UPDATE ON catalog_jobs TO catalog_researcher;
GRANT SELECT,INSERT,UPDATE ON catalog_candidates TO catalog_researcher;
GRANT SELECT ON published_games TO catalog_reader;
-- Assign login roles to these groups at deployment. Research credentials never receive publisher grants.
REVOKE ALL ON published_games,catalog_versions,media_manifests FROM catalog_researcher;
COMMIT;
