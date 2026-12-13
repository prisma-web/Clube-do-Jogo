#!/usr/bin/env bash

set -euo pipefail

while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_|POSTGRES|SOURCE_DATABASE_URL|TARGET_DATABASE_URL)' || true)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/sql-steps.sh
source "$ROOT/scripts/sql-steps.sh"
# shellcheck source=scripts/throwaway-postgres.sh
source "$ROOT/scripts/throwaway-postgres.sh"

PORT="${CDJ_PARITY_PORT:-55453}"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/cdj-neon-parity-XXXXXX")"
trap 'throwaway_pg_stop "$WORK"; rm -rf "$WORK"' EXIT

db() {
  local name="$1"
  shift
  PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -h "$WORK/sock" -p "$PORT" -U postgres -d "$name" "$@"
}

db_url() {
  node -e 'const u = new URL(process.argv[1]); u.pathname = "/" + process.argv[2]; console.log(u.toString())' "$THROWAWAY_PG_URL" "$1"
}

neon_prepare() {
  local name="$1"
  db postgres -c "CREATE DATABASE $name" > /dev/null
  db "$name" -c 'CREATE SCHEMA IF NOT EXISTS auth' -c 'CREATE EXTENSION pg_session_jwt' > /dev/null
  db "$name" < "$ROOT/infra/neon-app/001_neon_auth_compat.sql" > /dev/null
  apply_sql_steps "$ROOT" db "$name" > "$WORK/$name.log" 2>&1 || { tail -20 "$WORK/$name.log" >&2; exit 1; }
  db "$name" < "$ROOT/infra/neon-app/002_detach_auth_users_fks.sql" > /dev/null
  db "$name" < "$ROOT/infra/neon-app/003_neon_profile_lifecycle.sql" > /dev/null
  local file
  for file in "$ROOT"/infra/neon-app/00[123]_*.sql; do db "$name" < "$file" > /dev/null; done
}

throwaway_pg_start "$WORK" "$PORT"
cp "$ROOT"/tests/parity/pg_session_jwt/pg_session_jwt* "$WORK/pg/package/native/share/postgresql/extension/"

echo "> source: Supabase-shaped schema"
throwaway_pg_supabase_stub db postgres > /dev/null
db postgres > /dev/null <<'SQL'
ALTER TABLE auth.users ADD COLUMN aud text, ADD COLUMN role text, ADD COLUMN deleted_at timestamptz, ADD COLUMN is_anonymous boolean NOT NULL DEFAULT false;
ALTER TABLE auth.sessions ADD COLUMN user_agent text;
ALTER TABLE auth.mfa_factors ADD COLUMN friendly_name text, ADD COLUMN updated_at timestamptz;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), auth.jwt()->>'sub'), '')::uuid $$;
CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.jwt()->>'role') $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
SQL
apply_sql_steps "$ROOT" db postgres > "$WORK/source.log" 2>&1 || { tail -20 "$WORK/source.log" >&2; exit 1; }

echo "> neon_app and neon_copy: pg_session_jwt + 001 + schema + 002 + 003"
neon_prepare neon_app
neon_prepare neon_copy

echo "> neon_plain: 001 without pg_session_jwt"
db postgres -c 'CREATE DATABASE neon_plain' > /dev/null
db neon_plain < "$ROOT/infra/neon-app/001_neon_auth_compat.sql" > /dev/null
db neon_plain < "$ROOT/infra/neon-app/001_neon_auth_compat.sql" > /dev/null

cd "$ROOT"
[[ $# -gt 0 ]] || set -- tests/parity/neon-data-api.test.ts tests/parity/neon-lifecycle.test.ts tests/parity/supabase-to-neon.test.ts
NEON_PARITY_SOURCE_URL="$(db_url postgres)" \
NEON_PARITY_APP_URL="$(db_url neon_app)" \
NEON_PARITY_COPY_URL="$(db_url neon_copy)" \
NEON_PARITY_PLAIN_URL="$(db_url neon_plain)" \
NEON_PARITY_WORK="$WORK" \
  ${CDJ_PARITY_TESTS_COMMAND:-npx tsx --test --test-concurrency=1} "$@"
