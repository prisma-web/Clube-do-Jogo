#!/usr/bin/env bash

set -euo pipefail

while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_|POSTGRES|BACKUP_|CATALOG_|RESTORE_|MEDIA_|CLOUDFLARE_)' || true)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/sql-steps.sh
source "$ROOT/scripts/sql-steps.sh"
# shellcheck source=scripts/throwaway-postgres.sh
source "$ROOT/scripts/throwaway-postgres.sh"
# shellcheck source=scripts/throwaway-neon.sh
source "$ROOT/scripts/throwaway-neon.sh"

PORT="${CDJ_RESTORE_PORT:-55463}"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/cdj-restore-rehearsal-XXXXXX")"
trap 'throwaway_pg_stop "$WORK/live"; throwaway_pg_stop "$WORK/empty"; throwaway_pg_stop "$WORK/catalog"; rm -rf "$WORK"' EXIT
QUIET=(psql -X -q -v ON_ERROR_STOP=1)

echo "> empty: a cluster that never saw the app's roles"
throwaway_pg_start "$WORK/empty" "$((PORT + 1))" cloud_admin
EMPTY_ADMIN_URL="$THROWAWAY_PG_URL"
EXTENSIONS="$WORK/empty/pg/package/native/share/postgresql/extension"
cp "$ROOT"/tests/parity/pg_session_jwt/pg_session_jwt* "$EXTENSIONS/"
echo 'trusted = true' >> "$EXTENSIONS/pg_session_jwt.control"
"${QUIET[@]}" "$EMPTY_ADMIN_URL" -c 'CREATE ROLE neondb_owner LOGIN CREATEDB CREATEROLE REPLICATION BYPASSRLS'

echo "> live: the club's database, as neondb_owner"
throwaway_neon_start "$ROOT" "$WORK/live" "$PORT"
throwaway_neon_install "$ROOT" club "$WORK/club.log"
LIVE_ADMIN_URL="$THROWAWAY_NEON_ADMIN_URL"

echo "> catalog: a server of its own, as in Neon"
throwaway_pg_start "$WORK/catalog" "$((PORT + 2))" cloud_admin
THROWAWAY_NEON_ADMIN_URL="$THROWAWAY_PG_URL"
"${QUIET[@]}" "$THROWAWAY_PG_URL" -c 'CREATE ROLE neondb_owner LOGIN CREATEDB CREATEROLE REPLICATION BYPASSRLS' -c 'CREATE DATABASE catalog OWNER neondb_owner'
(cd "$ROOT/infra/catalog-db/neon" && PGOPTIONS='-c client_min_messages=warning' "${QUIET[@]}" -1 "$(throwaway_neon_url catalog neondb_owner)" \
  -f 001_cgdb_schema.sql -f 002_search_and_sort_indexes.sql -f 003_announcements.sql) > /dev/null

cd "$ROOT"
RESTORE_LIVE_URL="$LIVE_ADMIN_URL" RESTORE_CATALOG_URL="$THROWAWAY_PG_URL" RESTORE_EMPTY_URL="$EMPTY_ADMIN_URL" RESTORE_WORK="$WORK" \
  npx tsx --test --test-concurrency=1 tests/backup/restore-rehearsal.test.ts
