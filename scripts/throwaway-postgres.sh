# shellcheck shell=bash

THROWAWAY_PG_PACKAGE="@embedded-postgres/linux-x64@17.6.0-beta.15"

throwaway_pg_start() {
  local work="$1" port="$2" superuser="${3:-postgres}" bin
  mkdir -p "$work/pg" "$work/sock"
  (cd "$work/pg" && npm pack "$THROWAWAY_PG_PACKAGE" --silent >/dev/null && tar xzf ./*.tgz)
  node -e '
    const fs = require("fs"), path = require("path");
    const base = process.argv[1];
    for (const { source, target } of JSON.parse(fs.readFileSync(path.join(base, "native/pg-symlinks.json"), "utf8"))) {
      const t = path.join(base, target);
      if (!fs.existsSync(t)) fs.symlinkSync(path.basename(source), t);
    }' "$work/pg/package"
  bin="$work/pg/package/native/bin"
  chmod +x "$bin/"*
  "$bin/initdb" -D "$work/pgdata" -U "$superuser" --auth=trust --encoding=UTF8 --locale=C \
    --locale-provider=builtin --builtin-locale=C.UTF-8 >/dev/null
  "$bin/pg_ctl" -D "$work/pgdata" -w -l "$work/postgres.log" \
    -o "-c listen_addresses='' -c unix_socket_directories='$work/sock' -p $port" start >/dev/null
  THROWAWAY_PG_URL="postgresql://$superuser@localhost:$port/postgres?host=$(node -p 'encodeURIComponent(process.argv[1])' "$work/sock")"
  node -e '
    const [url, sock] = process.argv.slice(1); const u = new URL(url);
    if (u.hostname !== "localhost" || u.searchParams.get("host") !== sock) process.exit(1);
  ' "$THROWAWAY_PG_URL" "$work/sock" || { echo "A conexão não aponta para o socket local; abortando." >&2; return 1; }
}

throwaway_pg_stop() {
  local work="$1"
  [[ -f "$work/pgdata/postmaster.pid" ]] || return 0
  "$work/pg/package/native/bin/pg_ctl" -D "$work/pgdata" -m immediate stop >/dev/null 2>&1 || true
}

throwaway_pg_supabase_stub() {
  "$@" <<'SQL'
CREATE ROLE anon NOLOGIN NOINHERIT;
CREATE ROLE authenticated NOLOGIN NOINHERIT;
CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
CREATE SCHEMA extensions;
CREATE EXTENSION "uuid-ossp" SCHEMA extensions;
CREATE EXTENSION pgcrypto SCHEMA extensions;
ALTER DATABASE postgres SET search_path = "$user", public, extensions;
CREATE SCHEMA auth;
CREATE TABLE auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb,
  raw_app_meta_data jsonb,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE auth.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  not_after timestamptz,
  aal text
);
CREATE TABLE auth.mfa_factors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  factor_type text,
  status text,
  created_at timestamptz DEFAULT now()
);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('request.jwt.claim.role', true), '')::text $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
  $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
GRANT USAGE ON SCHEMA public, auth, extensions TO anon, authenticated, service_role;
CREATE PUBLICATION supabase_realtime;
SQL
}
