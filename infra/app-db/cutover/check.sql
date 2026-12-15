\set ON_ERROR_STOP on
\ir guard.sql

WITH settings AS (
  SELECT s.setrole, s.setdatabase, split_part(entry, '=', 1) AS name, substr(entry, strpos(entry, '=') + 1) AS value
  FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) entry
  WHERE s.setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))
), state AS (
  SELECT
    coalesce((SELECT value::boolean FROM settings WHERE setrole = 0 AND setdatabase <> 0 AND name = 'default_transaction_read_only'), false) AS read_only_default,
    (SELECT value FROM settings WHERE setrole = 'authenticator'::regrole AND name = 'pgrst.db_pre_request' ORDER BY setdatabase DESC LIMIT 1) AS pre_request,
    (SELECT prosrc FROM pg_proc WHERE oid = to_regprocedure('cutover.refuse_request()')) AS gate,
    (SELECT string_agg(setrole::regrole::text, ', ') FROM settings WHERE setrole NOT IN (0, 'authenticator'::regrole) AND name = 'default_transaction_read_only' AND NOT value::boolean) AS roles_still_writing,
    to_regnamespace('cutover') IS NOT NULL AS prepared,
    obj_description(to_regnamespace('cutover')::oid, 'pg_namespace')::timestamptz AS frozen_at,
    (SELECT string_agg(rolname, ', ') FROM pg_roles
     WHERE rolname IN ('authenticator', 'anon', 'authenticated', 'service_role') AND has_schema_privilege(oid, 'public', 'USAGE')) AS api_roles_reaching_public
), sessions AS (
  SELECT string_agg(format('%s (%s)', a.usename, a.application_name), ', ') AS older_than_freeze,
         count(*) FILTER (WHERE NOT r.rolsuper OR :'allow_superuser_sessions' <> 'yes') AS blocking
  FROM state, pg_stat_activity a JOIN pg_roles r ON r.oid = a.usesysid
  WHERE a.datname = current_database() AND a.backend_type = 'client backend' AND a.usename <> 'authenticator' AND a.backend_start < frozen_at
)
SELECT
  CASE WHEN NOT read_only_default AND pre_request IS NULL AND NOT prepared THEN 'open'
       WHEN NOT read_only_default OR pre_request IS DISTINCT FROM 'cutover.refuse_request' OR gate IS NULL OR roles_still_writing IS NOT NULL
         OR frozen_at IS NULL OR api_roles_reaching_public IS NOT NULL OR blocking > 0 THEN 'incomplete'
       WHEN gate LIKE '%clube_moved%' THEN 'moved'
       ELSE 'frozen' END AS state,
  read_only_default, pre_request, roles_still_writing, frozen_at, api_roles_reaching_public, older_than_freeze,
  EXISTS (SELECT FROM pg_stat_activity WHERE datname = current_database() AND usename = 'authenticator' AND query LIKE 'LISTEN%pgrst%') AS api_listening,
  pg_postmaster_start_time() AS server_started,
  (SELECT stats_reset FROM pg_stat_database WHERE datname = current_database()) AS counters_reset
FROM state, sessions;

SELECT schemaname AS schema, coalesce(relname, '(total)') AS "table",
       sum(n_tup_ins) AS inserted, sum(n_tup_upd) AS updated, sum(n_tup_del) AS deleted
FROM pg_stat_user_tables
WHERE schemaname IN ('public', 'private', 'auth')
GROUP BY GROUPING SETS ((schemaname), (schemaname, relname))
HAVING relname IS NULL OR sum(n_tup_ins + n_tup_upd + n_tup_del) > 0
ORDER BY schemaname, relname NULLS FIRST;

SELECT usename, application_name, state, backend_start, xact_start
FROM pg_stat_activity
WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid()
ORDER BY backend_start;
