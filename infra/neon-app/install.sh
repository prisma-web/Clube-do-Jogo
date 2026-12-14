#!/usr/bin/env bash

set -euo pipefail

url="${1:?usage: infra/neon-app/install.sh <database-url>}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/sql-steps.sh
source "$root/scripts/sql-steps.sh"

run_sql() {
  psql -X -q -v ON_ERROR_STOP=1 "$url"
}

run_app_sql() {
  perl -p "$root/infra/neon-app/rewrite.pl" | run_sql
}

run_sql <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_extension WHERE extname = 'pg_session_jwt')
     OR to_regnamespace('supabase_migrations') IS NOT NULL
     OR to_regnamespace('storage') IS NOT NULL
     OR EXISTS (SELECT FROM pg_tables WHERE schemaname IN ('public', 'private', 'cgdb', 'auth', 'auth_compat')) THEN
    RAISE EXCEPTION 'Expected an empty Neon app database with the Data API enabled';
  END IF;
END $$;
SQL

echo "> infra/neon-app/001_neon_auth_compat.sql"
run_sql < "$root/infra/neon-app/001_neon_auth_compat.sql"
apply_sql_steps "$root" run_app_sql
echo "> infra/neon-app/002_detach_auth_users_fks.sql"
run_sql < "$root/infra/neon-app/002_detach_auth_users_fks.sql"
echo "> infra/neon-app/003_neon_profile_lifecycle.sql"
run_sql < "$root/infra/neon-app/003_neon_profile_lifecycle.sql"
echo "> infra/neon-app/004_live_schema.sql"
run_sql < "$root/infra/neon-app/004_live_schema.sql"
