BEGIN;
DO $$ BEGIN CREATE ROLE catalog_studio NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT USAGE ON SCHEMA public TO catalog_studio;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO catalog_studio;
GRANT SELECT ON catalog_daily_metrics TO catalog_studio;
GRANT INSERT,UPDATE ON catalog_index,catalog_jobs,catalog_cohorts,catalog_cohort_games,worker_controls,catalog_events TO catalog_studio;
GRANT INSERT,UPDATE ON catalog_candidates,field_assertions,media_assets,video_embeds,catalog_editorial_records TO catalog_studio;
GRANT INSERT ON catalog_audit_events TO catalog_studio;

GRANT SELECT ON catalog_cohorts,catalog_cohort_games,source_policies,worker_controls TO catalog_researcher;
GRANT SELECT,INSERT,UPDATE ON agent_runs,source_fetches,catalog_events TO catalog_researcher;
GRANT SELECT ON catalog_editorial_records,game_names,game_releases,catalog_companies,game_company_roles,game_relations,game_classifications,duration_estimates,field_assertions,media_assets,video_embeds TO catalog_researcher;

GRANT SELECT ON catalog_editorial_records,game_names,game_releases,catalog_companies,game_company_roles,game_relations,game_classifications,duration_estimates,field_assertions,media_assets,video_embeds,source_policies,worker_controls TO catalog_publisher;
GRANT INSERT,UPDATE,DELETE ON catalog_editorial_records,game_names,game_releases,catalog_companies,game_company_roles,game_relations,game_classifications,duration_estimates,field_assertions,media_assets,video_embeds TO catalog_publisher;
GRANT INSERT ON catalog_events TO catalog_publisher;
COMMIT;
