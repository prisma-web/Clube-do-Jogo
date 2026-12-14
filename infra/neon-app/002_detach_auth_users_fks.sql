DO $$
DECLARE
  users regclass := to_regclass('auth_compat.users');
  fk record;
BEGIN
  IF users IS NULL THEN
    RETURN;
  END IF;
  FOR fk IN
    SELECT c.conname, c.conrelid::regclass AS owner, c.confdeltype, c.confupdtype,
           (SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.ord)
            FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS columns
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE c.contype = 'f' AND c.confrelid = users AND n.nspname <> 'auth_compat'
    ORDER BY n.nspname, t.relname, c.conname
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', fk.owner, fk.conname);
    IF fk.owner <> 'public.profiles'::regclass THEN
      EXECUTE format(
        'ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (%s) REFERENCES public.profiles(id) ON UPDATE %s ON DELETE %s',
        fk.owner, fk.conname, fk.columns,
        CASE fk.confupdtype WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' WHEN 'r' THEN 'RESTRICT' ELSE 'NO ACTION' END,
        CASE fk.confdeltype WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' WHEN 'r' THEN 'RESTRICT' ELSE 'NO ACTION' END);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('apply_log', 'log_from_status', 'trending_signals')
      AND p.prosrc ~ '\mauth_compat\.users\M'
  LOOP
    EXECUTE regexp_replace(pg_get_functiondef(f.oid), '\mauth_compat\.users\M', 'public.profiles', 'g');
  END LOOP;
END $$;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE TABLE IF NOT EXISTS private.deleted_accounts (
  user_id uuid PRIMARY KEY,
  deleted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.deleted_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.deleted_accounts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.session_assured()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT auth_compat.uid() IS NOT NULL
  AND coalesce(nullif(auth_compat.jwt()->>'sid', ''), nullif(auth_compat.jwt()->>'session_id', '')) IS NOT NULL
  AND (NOT EXISTS (SELECT 1 FROM pg_extension e WHERE e.extname = 'pg_session_jwt')
       OR coalesce(current_setting('pg_session_jwt.jwk', true), '') <> '')
  AND NOT EXISTS (SELECT 1 FROM private.deleted_accounts d WHERE d.user_id = auth_compat.uid())
  AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth_compat.uid() AND p.deleted_at IS NOT NULL);
$function$;

CREATE OR REPLACE FUNCTION public.list_own_sessions()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 claims jsonb := auth_compat.jwt();
 current_session text := coalesce(nullif(claims->>'sid', ''), nullif(claims->>'session_id', ''));
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 RETURN jsonb_build_array(jsonb_build_object(
  'id', current_session,
  'created_at', to_char(to_timestamp(coalesce((claims->>'iat')::double precision, extract(epoch FROM now()))) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'updated_at', NULL,
  'user_agent', NULL,
  'current', true));
END $function$;

DO $$
DECLARE
  leftovers text;
BEGIN
  SELECT string_agg(p.oid::regprocedure::text, ', ' ORDER BY p.oid::regprocedure::text) INTO leftovers
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname NOT IN ('auth', 'auth_compat', 'pg_catalog', 'information_schema')
    AND p.prosrc ~ '\m(auth|auth_compat)\.(users|sessions|mfa_factors|identities|refresh_tokens|mfa_challenges|mfa_amr_claims)\M';
  IF leftovers IS NOT NULL THEN
    RAISE EXCEPTION 'Functions still read Supabase auth tables: %', leftovers;
  END IF;
  SELECT string_agg(format('%I.%I', schemaname, viewname), ', ') INTO leftovers
  FROM pg_views
  WHERE schemaname NOT IN ('auth', 'auth_compat', 'pg_catalog', 'information_schema')
    AND definition ~ '\m(auth|auth_compat)\.(users|sessions|mfa_factors|identities)\M';
  IF leftovers IS NOT NULL THEN
    RAISE EXCEPTION 'Views still read Supabase auth tables: %', leftovers;
  END IF;
  SELECT string_agg(format('%I.%I.%I', schemaname, tablename, policyname), ', ') INTO leftovers
  FROM pg_policies
  WHERE coalesce(qual, '') || coalesce(with_check, '') ~ '\m(auth|auth_compat)\.(users|sessions|mfa_factors|identities)\M';
  IF leftovers IS NOT NULL THEN
    RAISE EXCEPTION 'Policies still read Supabase auth tables: %', leftovers;
  END IF;
END $$;

DROP TABLE IF EXISTS auth_compat.mfa_factors;
DROP TABLE IF EXISTS auth_compat.sessions;
DROP TABLE IF EXISTS auth_compat.users;
