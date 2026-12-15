\set ON_ERROR_STOP on
\ir guard.sql

SET default_transaction_read_only = off;

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('cutover.refuse_request()') IS NULL
    OR obj_description(to_regnamespace('cutover')::oid, 'pg_namespace') IS NULL
    OR has_schema_privilege('anon', 'public', 'USAGE')
    OR has_schema_privilege('authenticated', 'public', 'USAGE')
    OR has_schema_privilege('service_role', 'public', 'USAGE')
    OR NOT EXISTS (
      SELECT FROM pg_db_role_setting
      WHERE setrole = 0 AND setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
        AND 'default_transaction_read_only=on' = ANY (setconfig)
    ) OR NOT EXISTS (
      SELECT FROM pg_db_role_setting
      WHERE setrole = 'authenticator'::regrole AND setdatabase = 0
        AND 'pgrst.db_pre_request=cutover.refuse_request' = ANY (setconfig)
    ) THEN
    RAISE EXCEPTION 'The database is not frozen: run freeze.sql first';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION cutover.refuse_request() RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'clube_moved',
    HINT = 'O Clube do Jogo mudou de casa. Atualize o app, ou recarregue a página, para continuar.';
END $$;

COMMIT;

\ir reload.sql

SET default_transaction_read_only = on;
