BEGIN;
DO $$ BEGIN CREATE ROLE catalog_publisher NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT USAGE ON SCHEMA public TO catalog_publisher;
GRANT SELECT ON catalog_index,catalog_jobs,catalog_candidates,published_games,catalog_versions,media_manifests TO catalog_publisher;
GRANT UPDATE(aliases) ON catalog_index TO catalog_publisher;
GRANT UPDATE(state,updated_at) ON catalog_jobs TO catalog_publisher;
GRANT INSERT ON catalog_versions,published_games TO catalog_publisher;
GRANT UPDATE(payload,revision,published_at) ON published_games TO catalog_publisher;
COMMIT;
