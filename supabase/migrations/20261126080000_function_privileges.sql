-- ci: destructive-approved revokes EXECUTE from PUBLIC and anon on the public functions this role owns, re-granting authenticated and service_role where they had it; no data change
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
