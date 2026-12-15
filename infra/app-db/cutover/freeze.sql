\set ON_ERROR_STOP on
\ir guard.sql

SET default_transaction_read_only = off;

BEGIN;

DO $$
DECLARE
  foreign_hook text;
  writing_roles text;
BEGIN
  SELECT string_agg(entry, ', ') FILTER (WHERE s.setrole = 'authenticator'::regrole AND entry LIKE 'pgrst.db_pre_request=%'
                                           AND entry <> 'pgrst.db_pre_request=cutover.refuse_request'),
         string_agg(s.setrole::regrole::text, ', ') FILTER (WHERE s.setrole NOT IN (0, 'authenticator'::regrole)
                                           AND entry LIKE 'default_transaction_read_only=%' AND NOT split_part(entry, '=', 2)::boolean)
    INTO foreign_hook, writing_roles
  FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) entry
  WHERE s.setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()));
  IF foreign_hook IS NOT NULL THEN
    RAISE EXCEPTION 'authenticator already has another pre-request hook: %', foreign_hook;
  END IF;
  IF writing_roles IS NOT NULL THEN
    RAISE EXCEPTION 'These roles ignore a read-only database: %. Reset their default_transaction_read_only first', writing_roles;
  END IF;
END $$;

DO $$
BEGIN
  FOR attempt IN 1..45 LOOP
    PERFORM pg_stat_clear_snapshot();
    EXIT WHEN EXISTS (SELECT FROM pg_stat_activity WHERE datname = current_database() AND usename = 'authenticator' AND query LIKE 'LISTEN%pgrst%');
    IF attempt = 45 THEN
      RAISE EXCEPTION 'PostgREST is not listening for reloads, so the API could keep writing: nothing was changed';
    END IF;
    PERFORM pg_sleep(1);
  END LOOP;
END $$;

CREATE SCHEMA IF NOT EXISTS cutover;

SELECT coalesce((SELECT prosrc LIKE '%clube_moved%' FROM pg_proc WHERE oid = to_regprocedure('cutover.refuse_request()')), false) AS cutover_moved \gset
\if :cutover_moved
\else
CREATE OR REPLACE FUNCTION cutover.refuse_request() RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'clube_frozen',
    HINT = 'O Clube do Jogo está em manutenção. Seus dados estão guardados. Tente novamente em alguns minutos.';
END $$;
\endif

GRANT USAGE ON SCHEMA cutover TO PUBLIC;
GRANT EXECUTE ON FUNCTION cutover.refuse_request() TO PUBLIC;

CREATE TABLE IF NOT EXISTS cutover.public_usage (grantee text PRIMARY KEY);

INSERT INTO cutover.public_usage
SELECT coalesce(r.rolname, 'public')
FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) x LEFT JOIN pg_roles r ON r.oid = x.grantee
WHERE n.nspname = 'public' AND x.privilege_type = 'USAGE'
  AND (x.grantee = 0 OR r.rolname IN ('anon', 'authenticated', 'service_role'))
ON CONFLICT DO NOTHING;

REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
  reaching text;
BEGIN
  SELECT string_agg(rolname, ', ') INTO reaching FROM pg_roles
  WHERE rolname IN ('authenticator', 'anon', 'authenticated', 'service_role') AND has_schema_privilege(oid, 'public', 'USAGE');
  IF reaching IS NOT NULL THEN
    RAISE EXCEPTION 'API roles still reach the public schema: %. Nothing was changed', reaching;
  END IF;

  IF obj_description('cutover'::regnamespace, 'pg_namespace') IS NOT NULL AND NOT EXISTS (
    SELECT FROM pg_db_role_setting
    WHERE setrole = 0 AND setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
      AND 'default_transaction_read_only=on' = ANY (setconfig)
  ) THEN
    COMMENT ON SCHEMA cutover IS NULL;
  END IF;
  EXECUTE format('ALTER DATABASE %I SET default_transaction_read_only = on', current_database());
END $$;

ALTER ROLE authenticator SET pgrst.db_pre_request = 'cutover.refuse_request';
ALTER ROLE authenticator SET default_transaction_read_only = off;

COMMIT;

DO $$
BEGIN
  IF obj_description('cutover'::regnamespace, 'pg_namespace') IS NULL THEN
    EXECUTE format('COMMENT ON SCHEMA cutover IS %L', to_jsonb(clock_timestamp()) #>> '{}');
  END IF;
END $$;

SELECT a.usename, a.application_name, a.backend_start,
       CASE WHEN r.rolsuper AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN false
            ELSE pg_terminate_backend(a.pid, 5000) END AS closed
FROM pg_stat_activity a JOIN pg_roles r ON r.oid = a.usesysid
WHERE a.datname = current_database() AND a.backend_type = 'client backend' AND a.pid <> pg_backend_pid()
  AND a.usename <> 'authenticator'
  AND a.backend_start < obj_description('cutover'::regnamespace, 'pg_namespace')::timestamptz
ORDER BY closed, a.usename, a.backend_start;

\ir reload.sql

SET default_transaction_read_only = on;

DO $$
DECLARE
  reloaded timestamptz := clock_timestamp();
BEGIN
  FOR attempt IN 1..60 LOOP
    PERFORM pg_stat_clear_snapshot();
    EXIT WHEN NOT EXISTS (SELECT FROM pg_stat_activity WHERE datname = current_database() AND usename = 'authenticator' AND xact_start < reloaded);
    IF attempt = 60 THEN
      RAISE EXCEPTION 'An API transaction older than the freeze is still open: run freeze.sql again';
    END IF;
    PERFORM pg_sleep(0.5);
  END LOOP;
END $$;

DO $$
DECLARE
  still_open text;
BEGIN
  PERFORM pg_stat_clear_snapshot();
  SELECT string_agg(format('%s (%s) since %s', a.usename, a.application_name, a.backend_start), ', ') INTO still_open
  FROM pg_stat_activity a JOIN pg_roles r ON r.oid = a.usesysid
  WHERE a.datname = current_database() AND a.backend_type = 'client backend' AND a.pid <> pg_backend_pid()
    AND a.usename <> 'authenticator'
    AND a.backend_start < obj_description('cutover'::regnamespace, 'pg_namespace')::timestamptz
    AND NOT (r.rolsuper AND current_setting('cutover.allow_superuser_sessions') = 'yes');
  IF still_open IS NOT NULL THEN
    RAISE EXCEPTION 'The freeze is on, but sessions older than it can still write: %', still_open
      USING HINT = 'Close them and run freeze.sql again. For Supabase''s own superuser sessions, add -v allow_superuser_sessions=yes.';
  END IF;
END $$;
