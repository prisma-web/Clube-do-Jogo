\set ON_ERROR_STOP on
\ir guard.sql

SET default_transaction_read_only = off;

BEGIN;

DO $$
DECLARE
  entry record;
BEGIN
  IF current_setting('cutover.allow_after_move') <> 'yes' AND EXISTS (
    SELECT FROM pg_proc WHERE oid = to_regprocedure('cutover.refuse_request()') AND prosrc LIKE '%clube_moved%'
  ) THEN
    RAISE EXCEPTION 'moved.sql already ran, so members may be writing to Neon: nothing was changed'
      USING HINT = 'Reopening leaves two diverging databases. If Neon received no write, add -v allow_after_move=yes.';
  END IF;

  IF to_regclass('cutover.public_usage') IS NOT NULL THEN
    FOR entry IN SELECT grantee FROM cutover.public_usage LOOP
      EXECUTE format('GRANT USAGE ON SCHEMA public TO %s', CASE entry.grantee WHEN 'public' THEN 'PUBLIC' ELSE quote_ident(entry.grantee) END);
    END LOOP;
  END IF;

  IF EXISTS (
    SELECT FROM pg_db_role_setting s
    WHERE s.setrole = 'authenticator'::regrole AND s.setdatabase = 0
      AND 'pgrst.db_pre_request=cutover.refuse_request' = ANY (s.setconfig)
  ) THEN
    ALTER ROLE authenticator RESET pgrst.db_pre_request;
  END IF;
  ALTER ROLE authenticator RESET default_transaction_read_only;
  EXECUTE format('ALTER DATABASE %I RESET default_transaction_read_only', current_database());
END $$;

NOTIFY pgrst, 'reload config';

COMMIT;

SELECT pg_sleep(2);

SELECT a.usename, a.application_name, a.backend_start,
       CASE WHEN r.rolsuper AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN false
            ELSE pg_terminate_backend(a.pid, 5000) END AS closed
FROM pg_stat_activity a JOIN pg_roles r ON r.oid = a.usesysid
WHERE a.datname = current_database() AND a.backend_type = 'client backend' AND a.pid <> pg_backend_pid()
  AND a.usename <> 'authenticator'
ORDER BY closed, a.usename, a.backend_start;

DROP FUNCTION IF EXISTS cutover.refuse_request();
DROP TABLE IF EXISTS cutover.public_usage;
DROP SCHEMA IF EXISTS cutover;
