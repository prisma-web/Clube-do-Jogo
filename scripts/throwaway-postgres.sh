# shellcheck shell=bash

case "$(uname -sm)" in
  "Darwin arm64") THROWAWAY_PG_PLATFORM=darwin-arm64 ;;
  "Linux aarch64") THROWAWAY_PG_PLATFORM=linux-arm64 ;;
  *) THROWAWAY_PG_PLATFORM=linux-x64 ;;
esac
THROWAWAY_PG_PACKAGE="@embedded-postgres/$THROWAWAY_PG_PLATFORM@17.6.0-beta.15"

throwaway_pg_complete() { [[ -x "$1/bin/initdb" && -x "$1/bin/pg_ctl" && -x "$1/bin/postgres" ]]; }

throwaway_pg_install() {
  local extensions="${1:-}" key cache install build
  key="$THROWAWAY_PG_PLATFORM-${THROWAWAY_PG_PACKAGE##*@}-$({ declare -f throwaway_pg_install; [[ -z "$extensions" ]] || cat "$extensions"/*; } | sha256sum | cut -c1-12)" || return 1
  cache="${XDG_CACHE_HOME:-$HOME/.cache}/clube-do-jogo"
  install="$cache/postgres-$key"
  if ! throwaway_pg_complete "$install"; then
    mkdir -p "$cache" || return 1
    find "$cache" -maxdepth 1 -name 'build-*' -mmin +1440 -exec rm -rf {} +
    build="$(mktemp -d "$cache/build-XXXXXX")" || return 1
    { (cd "$build" && npm pack "$THROWAWAY_PG_PACKAGE" --silent >/dev/null && tar xzf ./*.tgz) && node -e '
      const fs = require("fs"), path = require("path");
      const base = process.argv[1];
      for (const { source, target } of JSON.parse(fs.readFileSync(path.join(base, "native/pg-symlinks.json"), "utf8"))) {
        const t = path.join(base, target);
        if (!fs.existsSync(t)) fs.symlinkSync(path.basename(source), t);
      }' "$build/package" &&
      chmod +x "$build/package/native/bin/"* &&
      { [[ -z "$extensions" ]] || cp "$extensions"/* "$build/package/native/share/postgresql/extension/"; } &&
      throwaway_pg_complete "$build/package/native"; } || { echo "Postgres install failed; nothing was saved in $cache" >&2; rm -rf "$build"; return 1; }
    throwaway_pg_complete "$install" || rm -rf "$install"
    node -e 'require("fs").renameSync(process.argv[1], process.argv[2])' "$build/package/native" "$install" 2>/dev/null || throwaway_pg_complete "$install" || { rm -rf "$build"; return 1; }
    rm -rf "$build"
  fi
  THROWAWAY_PG_BIN="$install/bin"
}

throwaway_pg_snapshot_path() {
  local inputs
  inputs="$(set -o pipefail; sha256sum "$@" | sha256sum | cut -c1-16)" || return 1
  echo "${XDG_CACHE_HOME:-$HOME/.cache}/clube-do-jogo/migrated-$THROWAWAY_PG_PLATFORM-$(date +%F)-$inputs"
}

throwaway_pg_copy() {
  if [[ "$THROWAWAY_PG_PLATFORM" == darwin-* ]]; then cp -cR "$1" "$2"; else cp -R --reflink=auto "$1" "$2"; fi
}

throwaway_pg_save_snapshot() {
  local work="$1" port="$2" snapshot="$3" cache partial
  cache="$(dirname "$snapshot")"
  "$THROWAWAY_PG_BIN/pg_ctl" -D "$work/pgdata" -m fast -w stop >/dev/null || return 1
  find "$cache" -maxdepth 1 -name 'migrated-*' -mmin +2880 -exec rm -rf {} +
  partial="$(mktemp -d "$cache/migrated-partial-XXXXXX")" || return 1
  throwaway_pg_copy "$work/pgdata" "$partial/pgdata" || { rm -rf "$partial"; return 1; }
  node -e 'require("fs").renameSync(process.argv[1], process.argv[2])' "$partial/pgdata" "$snapshot" 2>/dev/null || true
  rm -rf "$partial"
  throwaway_pg_start "$work" "$port"
}

throwaway_pg_start() {
  local work="$1" port="$2" superuser="${3:-postgres}" extensions="${4:-}" bin
  mkdir -p "$work/sock" || return 1
  throwaway_pg_install "$extensions" || return 1
  bin="$THROWAWAY_PG_BIN"
  [[ -f "$work/pgdata/PG_VERSION" ]] || "$bin/initdb" -D "$work/pgdata" -U "$superuser" --auth=trust --encoding=UTF8 --locale=C \
    --locale-provider=builtin --builtin-locale=C.UTF-8 >/dev/null || return 1
  "$bin/pg_ctl" -D "$work/pgdata" -w -l "$work/postgres.log" \
    -o "-c listen_addresses='' -c unix_socket_directories='$work/sock' -p $port" start >/dev/null || return 1
  THROWAWAY_PG_URL="postgresql://$superuser@localhost:$port/postgres?host=$(node -p 'encodeURIComponent(process.argv[1])' "$work/sock")"
  node -e '
    const [url, sock] = process.argv.slice(1); const u = new URL(url);
    if (u.hostname !== "localhost" || u.searchParams.get("host") !== sock) process.exit(1);
  ' "$THROWAWAY_PG_URL" "$work/sock" || { echo "A conexão não aponta para o socket local; abortando." >&2; return 1; }
}

throwaway_pg_stop() {
  local work="$1"
  [[ -f "$work/pgdata/postmaster.pid" ]] || return 0
  "$THROWAWAY_PG_BIN/pg_ctl" -D "$work/pgdata" -m immediate stop >/dev/null 2>&1 || true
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
