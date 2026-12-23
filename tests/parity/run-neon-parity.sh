#!/usr/bin/env bash

set -euo pipefail

while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_|POSTGRES|SOURCE_DATABASE_URL|TARGET_DATABASE_URL)' || true)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/sql-steps.sh
source "$ROOT/scripts/sql-steps.sh"
# shellcheck source=scripts/throwaway-postgres.sh
source "$ROOT/scripts/throwaway-postgres.sh"
# shellcheck source=scripts/throwaway-neon.sh
source "$ROOT/scripts/throwaway-neon.sh"

PORT="${CDJ_PARITY_PORT:-55453}"
NEON_PORT="${CDJ_PARITY_NEON_PORT:-$((PORT + 1))}"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/cdj-neon-parity-XXXXXX")"
trap 'throwaway_pg_stop "$WORK/neon"; throwaway_pg_stop "$WORK"; rm -rf "$WORK"' EXIT

db() {
  local name="$1"
  shift
  PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -h "$WORK/sock" -p "$PORT" -U postgres -d "$name" "$@"
}

neon() {
  local name="$1"
  shift
  PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -h "$WORK/neon/sock" -p "$NEON_PORT" -U cloud_admin -d "$name" "$@"
}

db_url() {
  node -e 'const u = new URL(process.argv[1]); u.pathname = "/" + process.argv[2]; if (process.argv[3]) u.username = process.argv[3]; console.log(u.toString())' "$@"
}

throwaway_pg_start "$WORK" "$PORT"
SOURCE_PG_URL="$THROWAWAY_PG_URL"
throwaway_neon_start "$ROOT" "$WORK/neon" "$NEON_PORT"
NEON_PG_URL="$THROWAWAY_NEON_ADMIN_URL"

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
db postgres <<'SQL'
ALTER TABLE public.games ADD COLUMN rawg_id integer;
CREATE UNIQUE INDEX games_rawg_id_key ON public.games (rawg_id);
DROP POLICY "Permitir insercao de jogo finalizado proprio" ON public.completed_games;
DROP POLICY "Permitir exclusao de jogo finalizado proprio" ON public.completed_games;
SQL

echo "> neon: hosted shape (cloud_admin owns auth and pg_session_jwt, neondb_owner is no superuser, no postgres role)"

echo "> neon_app and neon_copy: infra/neon-app/install.sh as neondb_owner"
throwaway_neon_install "$ROOT" neon_app "$WORK/neon_app.log"
throwaway_neon_install "$ROOT" neon_copy "$WORK/neon_copy.log"
if "$ROOT/infra/neon-app/install.sh" "$(db_url "$NEON_PG_URL" neon_copy neondb_owner)" > "$WORK/reinstall.log" 2>&1; then
  echo "Installer accepted a populated database" >&2
  exit 1
fi
grep -q 'Expected an empty Neon app database' "$WORK/reinstall.log"

echo "> neon_plain: 001 without pg_session_jwt"
neon postgres -c 'CREATE DATABASE neon_plain' > /dev/null
neon neon_plain < "$ROOT/infra/neon-app/001_neon_auth_compat.sql" > /dev/null
neon neon_plain < "$ROOT/infra/neon-app/001_neon_auth_compat.sql" > /dev/null

cd "$ROOT"
[[ $# -gt 0 ]] || set -- tests/parity/neon-data-api.test.ts tests/parity/visitor-reads.test.ts tests/parity/neon-lifecycle.test.ts tests/parity/supabase-to-neon.test.ts
NEON_PARITY_SOURCE_URL="$(db_url "$SOURCE_PG_URL" postgres)" \
NEON_PARITY_APP_URL="$(db_url "$NEON_PG_URL" neon_app)" \
NEON_PARITY_COPY_URL="$(db_url "$NEON_PG_URL" neon_copy)" \
NEON_PARITY_PLAIN_URL="$(db_url "$NEON_PG_URL" neon_plain)" \
NEON_PARITY_WORK="$WORK" \
  ${CDJ_PARITY_TESTS_COMMAND:-npx tsx --test --test-concurrency=1} "$@"
