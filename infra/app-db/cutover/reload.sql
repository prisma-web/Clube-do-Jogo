SELECT set_config('cutover.count_config_reads', (
  SELECT format('SELECT coalesce(sum(calls), 0) FROM %s.pg_stat_statements WHERE userid = %s AND query LIKE %L',
                extnamespace::regnamespace, 'authenticator'::regrole::oid, '%pg_db_role_setting%')
  FROM pg_extension WHERE extname = 'pg_stat_statements'
), false) \g /dev/null

DO $$
DECLARE
  reads bigint;
BEGIN
  IF current_setting('cutover.count_config_reads') <> '' THEN
    EXECUTE current_setting('cutover.count_config_reads') INTO reads;
  END IF;
  PERFORM set_config('cutover.config_reads', reads::text, false);
END $$;

NOTIFY pgrst, 'reload config';

DO $$
DECLARE
  before bigint := nullif(current_setting('cutover.config_reads'), '');
  reads bigint;
BEGIN
  IF before IS NULL THEN
    PERFORM pg_sleep(2);
    RAISE WARNING 'pg_stat_statements is missing, so only a request to the API can show that PostgREST reloaded';
    RETURN;
  END IF;
  FOR attempt IN 1..60 LOOP
    EXECUTE current_setting('cutover.count_config_reads') INTO reads;
    EXIT WHEN reads > before;
    IF attempt = 60 THEN
      RAISE EXCEPTION 'PostgREST did not re-read its settings, so it may not answer with the cutover message. API roles still have no access to the public schema. Run freeze.sql again';
    END IF;
    PERFORM pg_sleep(0.25);
  END LOOP;
END $$;
