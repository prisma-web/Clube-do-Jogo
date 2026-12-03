BEGIN;
DO $$ BEGIN CREATE ROLE catalog_app NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT catalog_reader TO catalog_app;
GRANT USAGE ON SCHEMA public TO catalog_app;
GRANT SELECT ON catalog_jobs TO catalog_app;
GRANT INSERT(game_id) ON catalog_jobs TO catalog_app;
GRANT UPDATE(demand) ON catalog_index TO catalog_app;
REVOKE ALL ON catalog_candidates,catalog_versions,media_manifests,catalog_audit_events FROM catalog_app;
COMMIT;
