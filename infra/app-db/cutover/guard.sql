DO $$
BEGIN
  IF to_regrole('supabase_admin') IS NULL THEN
    RAISE EXCEPTION 'This is not a Supabase database (no supabase_admin role): nothing was changed';
  END IF;
END $$;

SELECT :'HOST' LIKE '%.pooler.supabase.com' OR :'PORT' = '6543' OR :'USER' <> session_user
       OR current_setting('application_name') ILIKE '%supavisor%' AS cutover_pooled \gset
\if :cutover_pooled
DO $$
BEGIN
  RAISE EXCEPTION 'Connect directly to db.<ref>.supabase.co:5432, not through a pooler: nothing was changed';
END $$;
\endif

\if :{?allow_superuser_sessions}
\else
\set allow_superuser_sessions no
\endif
\if :{?allow_after_move}
\else
\set allow_after_move no
\endif
SELECT set_config('cutover.allow_superuser_sessions', :'allow_superuser_sessions', false),
       set_config('cutover.allow_after_move', :'allow_after_move', false) \g /dev/null
