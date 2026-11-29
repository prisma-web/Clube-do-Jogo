#!/usr/bin/env bash

set -euo pipefail

PG_META_REPO="https://github.com/supabase/postgres-meta"
PG_META_TAG="v0.96.6"
PG_SOCKET_PORT="55439"

MODE="write"
case "${1:-}" in
  "") ;;
  --check) MODE="check" ;;
  *) echo "Uso: $0 [--check]" >&2; exit 2 ;;
esac

while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_|POSTGRES)' || true)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/sql-steps.sh
source "$ROOT/scripts/sql-steps.sh"
# shellcheck source=scripts/throwaway-postgres.sh
source "$ROOT/scripts/throwaway-postgres.sh"
OUT="$ROOT/packages/data/src/database.types.ts"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/cdj-dbtypes-XXXXXX")"
PG_STARTED=0

cleanup() {
  if [[ "$PG_STARTED" == 1 ]]; then throwaway_pg_stop "$WORK"; fi
  rm -rf "$WORK"
}
trap cleanup EXIT

for tool in node npm git psql; do
  command -v "$tool" >/dev/null || { echo "Falta '$tool' no PATH." >&2; exit 1; }
done

echo "> Baixando postgres-meta $PG_META_TAG"
git -c advice.detachedHead=false clone -q --depth 1 --branch "$PG_META_TAG" "$PG_META_REPO" "$WORK/pgmeta"
(cd "$WORK/pgmeta" && npm ci --ignore-scripts --no-audit --no-fund --silent >/dev/null && npm run build --silent >/dev/null)

echo "> Baixando e iniciando Postgres local ($THROWAWAY_PG_PACKAGE, somente socket Unix em $WORK/sock)"
PG_STARTED=1
throwaway_pg_start "$WORK" "$PG_SOCKET_PORT"
DB_URL="$THROWAWAY_PG_URL"

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK/sock" -p "$PG_SOCKET_PORT" -U postgres -d postgres)
throwaway_pg_supabase_stub "${PSQL[@]}"

apply_sql_steps "$ROOT" "${PSQL[@]}"

echo "> Gerando tipos (schema public)"
GENERATED="$WORK/generated.ts"
cat > "$WORK/pgmeta/gen-types.mjs" <<'JS'
import { PostgresMeta } from './dist/lib/index.js'
import { apply } from './dist/server/templates/typescript.js'
const included = ['public']
const pgMeta = new PostgresMeta({ max: 1, connectionString: process.env.CDJ_DB_URL })
const results = await Promise.all([
  pgMeta.schemas.list(),
  pgMeta.tables.list({ includedSchemas: included, includeColumns: false }),
  pgMeta.foreignTables.list({ includedSchemas: included, includeColumns: false }),
  pgMeta.views.list({ includedSchemas: included, includeColumns: false }),
  pgMeta.materializedViews.list({ includedSchemas: included, includeColumns: false }),
  pgMeta.columns.list({ includedSchemas: included }),
  pgMeta.relationships.list(),
  pgMeta.functions.list({ includedSchemas: included }),
  pgMeta.types.list({ includeTableTypes: true, includeArrayTypes: true, includeSystemSchemas: true }),
])
await pgMeta.end()
for (const { error } of results) if (error) throw new Error(error.message)
const [schemas, tables, foreignTables, views, materializedViews, columns, relationships, functions, types] =
  results.map((r) => r.data)
process.stdout.write(await apply({
  schemas: schemas.filter(({ name }) => included.includes(name)),
  tables, foreignTables, views, materializedViews, columns, relationships,
  functions: functions.filter(({ return_type }) => !['trigger', 'event_trigger'].includes(return_type)),
  types,
  detectOneToOneRelationships: true,
  postgrestVersion: undefined,
}))
JS
(cd "$WORK/pgmeta" && CDJ_DB_URL="$DB_URL" node gen-types.mjs) > "$GENERATED"
grep -q 'export type Database' "$GENERATED" || { echo "Saída do postgres-meta inválida" >&2; cat "$GENERATED" >&2; exit 1; }

RESULT="$GENERATED"

if [[ "$MODE" == "check" ]]; then
  if diff "$OUT" "$RESULT" >/dev/null; then
    echo "database.types.ts está atualizado."
  else
    echo "database.types.ts difere do SQL do repositório. Rode $0." >&2
    exit 1
  fi
else
  cp "$RESULT" "$OUT"
  echo "> Gravado $OUT"
fi
