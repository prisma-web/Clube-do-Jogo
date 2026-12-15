#!/usr/bin/env bash

set -euo pipefail

while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_|POSTGRES|GOTRUE_)' || true)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/sql-steps.sh
source "$ROOT/scripts/sql-steps.sh"

POSTGRES_IMAGE=public.ecr.aws/supabase/postgres:17.6.1.156
GOTRUE_IMAGE=public.ecr.aws/supabase/gotrue:v2.194.0
POSTGREST_IMAGE=public.ecr.aws/supabase/postgrest:v14.15
PORT="${CDJ_FREEZE_PORT:-55463}"
AUTH_PORT=$((PORT + 1))
REST_PORT=$((PORT + 2))
JWT_SECRET=throwaway-jwt-secret-with-at-least-32-characters
NAME="cdj-freeze-$$"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/cdj-freeze-XXXXXX")"
DB_URL="postgresql://postgres:postgres@127.0.0.1:$PORT/postgres"

cleanup() {
  docker rm -fv "$NAME-rest" "$NAME-auth" "$NAME-db" > /dev/null 2>&1 || true
  docker network rm "$NAME" > /dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

wait_for() {
  local what="$1" container="$2"
  shift 2
  for _ in $(seq 120); do
    "$@" > /dev/null 2>&1 && return 0
    sleep 0.5
  done
  echo "$what did not start" >&2
  docker logs --tail 30 "$container" >&2
  exit 1
}

db() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 "$DB_URL" "$@"; }

echo "> $POSTGRES_IMAGE"
docker network create "$NAME" > /dev/null
docker run -d --name "$NAME-db" --network "$NAME" --network-alias db -p "127.0.0.1:$PORT:5432" \
  -e POSTGRES_PASSWORD=postgres "$POSTGRES_IMAGE" > /dev/null
wait_for Postgres "$NAME-db" db -c 'SELECT 1'
docker exec "$NAME-db" psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres \
  -c "ALTER ROLE authenticator PASSWORD 'postgres'" -c "ALTER ROLE supabase_auth_admin PASSWORD 'postgres'" \
  -c "ALTER ROLE supabase_admin PASSWORD 'postgres'"

echo "> $GOTRUE_IMAGE"
docker run -d --name "$NAME-auth" --network "$NAME" -p "127.0.0.1:$AUTH_PORT:9999" \
  -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL="http://127.0.0.1:$AUTH_PORT" \
  -e GOTRUE_SITE_URL=http://127.0.0.1 -e GOTRUE_DB_DRIVER=postgres \
  -e GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:postgres@db:5432/postgres \
  -e GOTRUE_JWT_SECRET="$JWT_SECRET" -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
  -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true "$GOTRUE_IMAGE" > /dev/null
wait_for GoTrue "$NAME-auth" curl -fsS "http://127.0.0.1:$AUTH_PORT/health"

echo "> app schema, as postgres"
apply_sql_steps "$ROOT" db > "$WORK/steps.log" 2>&1 || { tail -20 "$WORK/steps.log" >&2; exit 1; }
db -c 'CREATE EXTENSION pg_graphql'

echo "> $POSTGREST_IMAGE"
docker run -d --name "$NAME-rest" --network "$NAME" -p "127.0.0.1:$REST_PORT:3000" \
  -e PGRST_DB_URI=postgres://authenticator:postgres@db:5432/postgres -e PGRST_DB_SCHEMAS=public,graphql_public \
  -e PGRST_DB_EXTRA_SEARCH_PATH=public,extensions -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET="$JWT_SECRET" "$POSTGREST_IMAGE" > /dev/null
wait_for PostgREST "$NAME-rest" curl -fsS "http://127.0.0.1:$REST_PORT/"

cd "$ROOT"
[[ $# -gt 0 ]] || set -- tests/cutover/freeze.test.ts
CUTOVER_DB_URL="$DB_URL" \
CUTOVER_AUTH_URL="http://127.0.0.1:$AUTH_PORT" \
CUTOVER_REST_URL="http://127.0.0.1:$REST_PORT" \
CUTOVER_REST_CONTAINER="$NAME-rest" \
CUTOVER_DB_CONTAINER="$NAME-db" \
CUTOVER_JWT_SECRET="$JWT_SECRET" \
  npx tsx --test --test-concurrency=1 "$@"
