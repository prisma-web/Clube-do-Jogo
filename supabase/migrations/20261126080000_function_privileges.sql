-- Function privilege hygiene (security audit: "definer functions executable by anon").
--
-- Functions created without an explicit ACL are executable by PUBLIC, which includes anon.
-- Every one of them fails closed for anon today (auth.uid()/club_role checks), so this is
-- defence in depth. For each function in schema public that this role owns and that does
-- not belong to an extension:
--   1. roles that can execute it today (authenticated, service_role) get an explicit grant,
--      so nothing they call changes;
--   2. EXECUTE is revoked from PUBLIC and anon.
-- Trigger functions get no grants: Postgres checks EXECUTE on a trigger function only when
-- the trigger is created, not when it fires, so revoking PUBLIC cannot break writes (the
-- local stack verifies this: votes/comments/notes/profile triggers run as authenticated
-- and signup's handle_new_user runs as supabase_auth_admin).
-- Finally, functions this role creates later in public are no longer granted to anon.
-- Must run after every migration that creates functions; re-running it is harmless.
BEGIN;

DO $$
DECLARE f record; grantee text;
BEGIN
 FOR f IN
  SELECT p.oid, p.oid::regprocedure AS sig, p.prorettype = 'trigger'::regtype AS is_trigger
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind IN ('f', 'p')
    AND pg_get_userbyid(p.proowner) = current_user
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
 LOOP
  IF NOT f.is_trigger THEN
   FOREACH grantee IN ARRAY ARRAY['authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = grantee) AND has_function_privilege(grantee, f.oid, 'EXECUTE') THEN
     EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', f.sig, grantee);
    END IF;
   END LOOP;
  END IF;
  EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f.sig);
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
   EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', f.sig);
  END IF;
 END LOOP;
END $$;

DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
  EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon', current_user);
 END IF;
END $$;

COMMIT;
