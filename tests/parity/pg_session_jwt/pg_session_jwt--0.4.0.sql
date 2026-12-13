CREATE FUNCTION auth.decode_segment(segment text) RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT convert_from(decode(translate(segment, '-_', '+/') || repeat('=', (4 - length(segment) % 4) % 4), 'base64'), 'UTF8')::jsonb
$$;

CREATE FUNCTION auth.init() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF coalesce(current_setting('pg_session_jwt.jwk', true), '') = '' THEN
    RAISE EXCEPTION 'pg_session_jwt.jwk is not set' USING ERRCODE = '28000';
  END IF;
  PERFORM set_config('pg_session_jwt.session', '', true);
END $$;

CREATE FUNCTION auth.jwt_session_init(jwt text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  parts text[] := string_to_array(jwt, '.');
  jwk jsonb := nullif(current_setting('pg_session_jwt.jwk', true), '')::jsonb;
  header jsonb;
  claims jsonb;
BEGIN
  IF jwk IS NULL THEN RAISE EXCEPTION 'pg_session_jwt.jwk is not set' USING ERRCODE = '28000'; END IF;
  IF cardinality(parts) <> 3 THEN RAISE EXCEPTION 'invalid JWT encoding' USING ERRCODE = '28000'; END IF;
  header := auth.decode_segment(parts[1]);
  claims := auth.decode_segment(parts[2]);
  IF header->>'alg' IS DISTINCT FROM jwk->>'alg' OR header->>'kid' IS DISTINCT FROM jwk->>'kid' THEN
    RAISE EXCEPTION 'JWT was not signed by the configured JWK' USING ERRCODE = '28000';
  END IF;
  IF (claims->>'exp')::bigint <= extract(epoch FROM now()) THEN
    RAISE EXCEPTION 'Token used after it was expired' USING ERRCODE = '28000';
  END IF;
  PERFORM set_config('pg_session_jwt.session', claims::text, true);
END $$;

CREATE FUNCTION auth.session() RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE
  raw text;
BEGIN
  IF coalesce(current_setting('pg_session_jwt.jwk', true), '') <> '' THEN
    raw := current_setting('pg_session_jwt.session', true);
  ELSE
    raw := current_setting('request.jwt.claims', true);
  END IF;
  IF coalesce(raw, '') = '' OR NOT pg_input_is_valid(raw, 'jsonb') THEN
    RETURN 'null'::jsonb;
  END IF;
  RETURN raw::jsonb;
END $$;

CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN jsonb_typeof(auth.session()->'sub') = 'string' THEN auth.session()->>'sub' END
$$;

CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN auth.user_id() ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN auth.user_id()::uuid END
$$;

CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT auth.session()
$$;
