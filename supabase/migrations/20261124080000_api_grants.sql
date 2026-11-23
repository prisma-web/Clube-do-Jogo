BEGIN;
-- Explicit grants make the migration independent of dashboard default privileges.
GRANT USAGE ON SCHEMA public TO authenticated,service_role;
GRANT SELECT ON clubs,club_memberships,club_settings,club_cycles,club_boosts,club_invites,club_audit_events,club_reports,account_preferences,user_blocks,theme_catalog,checkout_orders,club_theme_licenses,catalog_game_links,club_cycle_changes,account_deletion_requests TO authenticated;
GRANT INSERT,UPDATE,DELETE ON account_preferences,user_blocks TO authenticated;
GRANT INSERT ON club_reports,account_deletion_requests TO authenticated;
GRANT UPDATE ON club_settings TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
REVOKE INSERT,UPDATE,DELETE ON user_roles FROM authenticated,anon;
COMMIT;
