DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    BEGIN
      CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
    EXCEPTION WHEN insufficient_privilege THEN
      CREATE ROLE service_role NOLOGIN NOINHERIT;
      RAISE WARNING 'service_role was created without BYPASSRLS; grant it from a role that holds BYPASSRLS';
    END;
  END IF;
END $$;

DO $$
DECLARE
  grantee text;
  api_role text;
BEGIN
  FOR grantee, api_role IN
    SELECT g.rolname, r.name
    FROM pg_roles g
    CROSS JOIN unnest(CASE WHEN g.rolname = 'anonymous' THEN ARRAY['anon'] ELSE ARRAY['anon', 'authenticated', 'service_role'] END) r(name)
    WHERE g.rolname IN ('authenticator', 'pgrst_authenticator', 'anonymous', current_user) AND NOT g.rolsuper
    ORDER BY 1, 2
  LOOP
    CONTINUE WHEN pg_has_role(grantee, api_role, 'MEMBER');
    BEGIN
      EXECUTE format('GRANT %I TO %I', api_role, grantee);
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE WARNING '% was not granted to %: grant it from a role that holds ADMIN OPTION on %', api_role, grantee, api_role;
    END;
  END LOOP;
END $$;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET search_path = "$user", public, extensions', current_database());
END $$;
SELECT set_config('search_path', '"$user", public, extensions', false);

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS auth_compat;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL THEN
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;

    CREATE TABLE IF NOT EXISTS auth_compat.users (
      id uuid PRIMARY KEY,
      email text,
      raw_user_meta_data jsonb,
      raw_app_meta_data jsonb,
      created_at timestamptz DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS auth_compat.sessions (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES auth_compat.users(id) ON DELETE CASCADE,
      created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now(),
      not_after timestamptz,
      aal text,
      user_agent text
    );
    CREATE TABLE IF NOT EXISTS auth_compat.mfa_factors (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES auth_compat.users(id) ON DELETE CASCADE,
      factor_type text,
      status text,
      created_at timestamptz DEFAULT now()
    );
  END IF;
END $$;

DO $$
DECLARE
  extension boolean := EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_session_jwt');
  trusted_body text := 'SELECT true';
  claims_body text;
  uid_body text;
BEGIN
  IF extension THEN
    trusted_body := $body$
      SELECT coalesce(current_setting('pg_session_jwt.jwk', true), '') <> ''
        OR (session_user = 'authenticator'
            AND coalesce(current_setting('role', true), '') = 'authenticated'
            AND coalesce(c.claims->>'role', '') = 'authenticated')
      FROM (SELECT CASE WHEN pg_input_is_valid(g.raw, 'jsonb') THEN g.raw::jsonb END AS claims
            FROM (SELECT nullif(current_setting('request.jwt.claims', true), '') AS raw) g) c
    $body$;
  END IF;
  EXECUTE format('CREATE OR REPLACE FUNCTION auth_compat.claims_trusted() RETURNS boolean LANGUAGE sql STABLE BEGIN ATOMIC %s; END', trusted_body);

  IF extension THEN
    claims_body := $body$
      SELECT CASE WHEN auth_compat.claims_trusted() AND jsonb_typeof(s.claims) = 'object' THEN s.claims ELSE '{}'::jsonb END
      FROM (SELECT auth.session() AS claims) s
    $body$;
    uid_body := $body$
      SELECT CASE WHEN s.sub ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN s.sub::uuid END
      FROM (SELECT auth.jwt()->>'sub' AS sub) s
    $body$;
  ELSE
    claims_body := $body$
      SELECT coalesce(CASE WHEN jsonb_typeof(s.claims) = 'object' THEN s.claims END, '{}'::jsonb)
      FROM (SELECT CASE WHEN pg_input_is_valid(g.raw, 'jsonb') THEN g.raw::jsonb END AS claims
            FROM (SELECT nullif(current_setting('request.jwt.claims', true), '') AS raw) g) s
    $body$;
    uid_body := $body$
      SELECT CASE WHEN s.sub ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN s.sub::uuid END
      FROM (SELECT coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), auth.jwt()->>'sub') AS sub) s
    $body$;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass
                 AND d.objid = to_regprocedure('auth.jwt()') AND d.deptype = 'e') THEN
    EXECUTE format('CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE BEGIN ATOMIC %s; END', claims_body);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass
                 AND d.objid = to_regprocedure('auth.uid()') AND d.deptype = 'e') THEN
    EXECUTE format('CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE BEGIN ATOMIC %s; END', uid_body);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION auth_compat.role() RETURNS text LANGUAGE sql STABLE
BEGIN ATOMIC
  SELECT CASE
    WHEN r.caller = 'service_role' THEN 'service_role'
    WHEN r.caller NOT IN ('anon', 'anonymous', 'authenticated') AND auth.jwt()->>'role' = 'service_role' THEN 'service_role'
    WHEN auth.uid() IS NOT NULL AND auth_compat.claims_trusted() THEN 'authenticated'
    ELSE 'anon'
  END
  FROM (SELECT coalesce(nullif(current_setting('role', true), 'none'), session_user::text) AS caller) r;
END;

CREATE OR REPLACE FUNCTION auth_compat.jwt() RETURNS jsonb LANGUAGE sql STABLE RETURN auth.jwt();
CREATE OR REPLACE FUNCTION auth_compat.uid() RETURNS uuid LANGUAGE sql STABLE RETURN auth.uid();

GRANT USAGE ON SCHEMA public, auth_compat, extensions TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth_compat.jwt(), auth_compat.uid(), auth_compat.role(), auth_compat.claims_trusted() TO anon, authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;
