#!/usr/bin/env bash

set -euo pipefail

while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_|POSTGRES)' || true)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/sql-steps.sh
source "$ROOT/scripts/sql-steps.sh"
# shellcheck source=scripts/throwaway-postgres.sh
source "$ROOT/scripts/throwaway-postgres.sh"
[[ $# -gt 0 ]] || { echo "Uso: $0 tests/sql/<arquivo>.test.ts [...]" >&2; exit 2; }

PORT=55443
WORK="$(mktemp -d "${TMPDIR:-/tmp}/cdj-sql-tests-XXXXXX")"
trap 'throwaway_pg_stop "$WORK"; rm -rf "$WORK"' EXIT
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK/sock" -p "$PORT" -U postgres -d postgres)

cd "$ROOT"
SNAPSHOT="$(throwaway_pg_snapshot_path tests/sql/run-throwaway.sh scripts/throwaway-postgres.sh scripts/sql-steps.sh infra/app-db/legacy/*.sql supabase/migrations/*.sql)"
if [[ ! -d "$SNAPSHOT" ]] || ! throwaway_pg_copy "$SNAPSHOT" "$WORK/pgdata" || ! throwaway_pg_start "$WORK" "$PORT"; then
  rm -rf "$WORK/pgdata"
  throwaway_pg_start "$WORK" "$PORT"
  rm -rf "$SNAPSHOT"
  throwaway_pg_supabase_stub "${PSQL[@]}" > /dev/null
  "${PSQL[@]}" <<'SQL'
ALTER TABLE auth.users ADD COLUMN aud text, ADD COLUMN role text;
ALTER TABLE auth.mfa_factors ADD COLUMN friendly_name text, ADD COLUMN updated_at timestamptz;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), auth.jwt()->>'sub'), '')::uuid $$;
CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.jwt()->>'role') $$;
CREATE SCHEMA vault;
CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text UNIQUE, secret text NOT NULL);
CREATE VIEW vault.decrypted_secrets AS SELECT id, name, secret AS decrypted_secret FROM vault.secrets;
CREATE FUNCTION vault.create_secret(new_secret text, new_name text) RETURNS uuid LANGUAGE sql AS
  $$ INSERT INTO vault.secrets(name, secret) VALUES (new_name, new_secret) RETURNING id $$;
SQL
  apply_sql_steps "$ROOT" "${PSQL[@]}" > "$WORK/steps.log" 2>&1 || { tail -20 "$WORK/steps.log" >&2; exit 1; }
  [[ -n "${CI:-}" ]] || throwaway_pg_save_snapshot "$WORK" "$PORT" "$SNAPSHOT"
fi
LOCAL_DB_URL="$THROWAWAY_PG_URL" ${CDJ_SQL_TESTS_COMMAND:-npx tsx --test --test-concurrency=1} "$@"
