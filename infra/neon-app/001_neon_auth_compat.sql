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

CREATE OR REPLACE FUNCTION auth_compat.request_claims() RETURNS jsonb LANGUAGE plpgsql STABLE
SET search_path TO pg_catalog, pg_temp AS $$
DECLARE
  raw text := nullif(current_setting('request.jwt.claims', true), '');
  claims jsonb;
BEGIN
  IF raw IS NULL OR NOT pg_input_is_valid(raw, 'jsonb') THEN RETURN NULL; END IF;
  claims := raw::jsonb;
  RETURN CASE WHEN jsonb_typeof(claims) = 'object' THEN claims END;
END $$;

DO $$
DECLARE
  extension boolean := EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_session_jwt');
  trusted_body text := 'SELECT true';
  jwt_body text := 'BEGIN RETURN coalesce(auth_compat.request_claims(), ''{}''::jsonb); END';
  sub_source text := $source$auth_compat.jwt()->>'sub'$source$;
BEGIN
  IF extension THEN
    trusted_body := $body$
      SELECT coalesce(current_setting('pg_session_jwt.jwk', true), '') <> ''
        OR (session_user = 'authenticator'
            AND coalesce(current_setting('role', true), '') = 'authenticated'
            AND coalesce(auth_compat.request_claims()->>'role', '') = 'authenticated')
    $body$;
    EXECUTE $sql$
      CREATE OR REPLACE FUNCTION auth_compat.verified_session() RETURNS jsonb LANGUAGE sql STABLE
      SET search_path TO pg_catalog
      BEGIN ATOMIC
        SELECT auth.session();
      END
    $sql$;
    GRANT EXECUTE ON FUNCTION auth_compat.verified_session() TO anon, authenticated, service_role;
    jwt_body := $body$
      DECLARE
        claims jsonb;
      BEGIN
        IF coalesce(current_setting('pg_session_jwt.jwk', true), '') <> '' THEN
          claims := auth_compat.verified_session();
        ELSIF auth_compat.claims_trusted() THEN
          claims := auth_compat.request_claims();
        END IF;
        RETURN coalesce(CASE WHEN jsonb_typeof(claims) = 'object' THEN claims END, '{}'::jsonb);
      END
    $body$;
  ELSE
    sub_source := $source$coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), auth_compat.jwt()->>'sub')$source$;
  END IF;
  EXECUTE format('CREATE OR REPLACE FUNCTION auth_compat.claims_trusted() RETURNS boolean LANGUAGE sql STABLE BEGIN ATOMIC %s; END', trusted_body);
  EXECUTE format('CREATE OR REPLACE FUNCTION auth_compat.jwt() RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO pg_catalog, pg_temp AS %L', jwt_body);
  EXECUTE format($sql$
    CREATE OR REPLACE FUNCTION auth_compat.uid() RETURNS uuid LANGUAGE plpgsql STABLE SET search_path TO pg_catalog, pg_temp AS $fn$
    DECLARE
      sub text := %s;
    BEGIN
      RETURN CASE WHEN sub ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN sub::uuid END;
    END $fn$
  $sql$, sub_source);

  IF NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass
                 AND d.objid = to_regprocedure('auth.jwt()') AND d.deptype = 'e') THEN
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE RETURN auth_compat.jwt();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass
                 AND d.objid = to_regprocedure('auth.uid()') AND d.deptype = 'e') THEN
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE RETURN auth_compat.uid();
  END IF;
END $$;

CREATE OR REPLACE FUNCTION auth_compat.role() RETURNS text LANGUAGE sql STABLE
BEGIN ATOMIC
  SELECT CASE
    WHEN r.caller = 'service_role' THEN 'service_role'
    WHEN r.caller NOT IN ('anon', 'anonymous', 'authenticated') AND auth_compat.jwt()->>'role' = 'service_role' THEN 'service_role'
    WHEN auth_compat.uid() IS NOT NULL THEN 'authenticated'
    ELSE 'anon'
  END
  FROM (SELECT coalesce(nullif(current_setting('role', true), 'none'), session_user::text) AS caller) r;
END;

GRANT USAGE ON SCHEMA public, auth_compat, extensions TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth_compat.jwt(), auth_compat.uid(), auth_compat.role(), auth_compat.claims_trusted(), auth_compat.request_claims()
  TO anon, authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;
