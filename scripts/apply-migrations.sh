#!/usr/bin/env bash

set -euo pipefail

usage() {
  echo "Uso: SUPABASE_DB_URL=... $0 plan|apply [--out DIR]" >&2
  exit 2
}

MODE="${1:-}"
[[ "$MODE" == plan || "$MODE" == apply ]] || usage
shift
OUT=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --out) OUT="$2"; shift 2 ;;
    *) usage ;;
  esac
done

DB_URL="${SUPABASE_DB_URL:-}"
[[ -n "$DB_URL" ]] || { echo "SUPABASE_DB_URL não está definido." >&2; exit 1; }
while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_)' || true)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIR="${CDJ_MIGRATIONS_DIR:-$ROOT/supabase/migrations}"
GATE=(node "$ROOT/scripts/migrations-gate.mjs")
PSQL="${CDJ_PG_BIN:+$CDJ_PG_BIN/}psql"
PG_DUMP="${CDJ_PG_BIN:+$CDJ_PG_BIN/}pg_dump"
LOCK_TIMEOUT="${CDJ_MIGRATION_LOCK_TIMEOUT:-10s}"
OUT="${OUT:-$(mktemp -d "${TMPDIR:-/tmp}/cdj-migrations-XXXXXX")}"
mkdir -p "$OUT"
SUMMARY="$OUT/summary.md"
: > "$SUMMARY"

db() { "$PSQL" -X -q -v ON_ERROR_STOP=1 -d "$DB_URL" "$@"; }
read_only() { db -tA --single-transaction -c 'SET TRANSACTION READ ONLY' "$@"; }
say() { printf '%s\n' "$*" | tee -a "$SUMMARY"; }

finish() {
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then cat "$SUMMARY" >> "$GITHUB_STEP_SUMMARY"; fi
  echo "> Resumo e evidências em $OUT"
}
trap finish EXIT

recorded_versions() {
  read_only -c 'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version'
}

count_rows() {
  local values="" table
  for table in "$@"; do
    [[ "$table" =~ ^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$ ]] || { echo "Sem contagem para $table (nome fora do padrão)" >&2; continue; }
    values+="${values:+,}('$table')"
  done
  [[ -n "$values" ]] || return 0
  read_only -F ' ' -c "
    SELECT t, CASE WHEN to_regclass(t) IS NULL THEN '-'
      ELSE (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %s', to_regclass(t)), false, true, '')))[1]::text END
    FROM (VALUES $values) AS v(t)" | LC_ALL=C sort
}

echo "> Lendo o histórico de produção (somente leitura)"
if [[ "$(read_only -c "SELECT to_regclass('supabase_migrations.schema_migrations') IS NOT NULL")" == t ]]; then
  recorded_versions > "$OUT/recorded-before.txt"
  HISTORY=(--applied "$OUT/recorded-before.txt")
else
  : > "$OUT/recorded-before.txt"
  HISTORY=(--no-history)
fi

say "## Migrations ($MODE)"
say ""
if ! "${GATE[@]}" plan --dir "$DIR" "${HISTORY[@]}" > "$OUT/pending.txt" 2> "$OUT/gate.log"; then
  cat "$OUT/gate.log" >&2
  say "Recusado pelo gate. Nada foi aplicado."
  say ""
  say '```'
  cat "$OUT/gate.log" >> "$SUMMARY"
  say '```'
  exit 1
fi
cat "$OUT/gate.log" >&2
mapfile -t PENDING < "$OUT/pending.txt"

if [[ ${#PENDING[@]} -eq 0 ]]; then
  say "Nada pendente; produção registra $(wc -l < "$OUT/recorded-before.txt" | tr -d ' ') versões."
  exit 0
fi

say "Pendentes:"
for file in "${PENDING[@]}"; do say "- \`$(basename "$file")\`"; done
[[ "$MODE" == plan ]] && exit 0

echo "> Dump do schema antes de aplicar"
"$PG_DUMP" --schema-only --schema=public --schema=supabase_migrations -d "$DB_URL" -f "$OUT/schema-before.sql"

mapfile -t TABLES < <("${GATE[@]}" tables "${PENDING[@]}" | sort -u)
count_rows "${TABLES[@]}" > "$OUT/counts-before.txt"

cat > "$OUT/record.sql" <<'SQL'
SET LOCAL lock_timeout = :'lock_timeout';
INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES (:'version', :'name');
SQL

APPLIED=()
for file in "${PENDING[@]}"; do
  base="$(basename "$file" .sql)"
  version="${base%%_*}"
  echo "> Aplicando $base"
  if ! db --single-transaction -v lock_timeout="$LOCK_TIMEOUT" -v version="$version" -v name="${base#*_}" \
      -f "$OUT/record.sql" -f "$file" 2>&1 | tee "$OUT/apply-$version.log"; then
    say ""
    say "Falhou em \`$base\`; a transação dele foi desfeita. Aplicadas antes da falha: ${APPLIED[*]:-nenhuma}."
    exit 1
  fi
  APPLIED+=("$version")
done

recorded_versions > "$OUT/recorded-after.txt"
for version in "${APPLIED[@]}"; do
  grep -qx "$version" "$OUT/recorded-after.txt" || { say "A versão $version não ficou registrada."; exit 1; }
done
count_rows "${TABLES[@]}" > "$OUT/counts-after.txt"
"$PG_DUMP" --schema-only --schema=public --schema=supabase_migrations -d "$DB_URL" -f "$OUT/schema-after.sql"

say ""
say "Aplicadas e registradas: ${APPLIED[*]}"
if [[ ${#TABLES[@]} -gt 0 ]]; then
  say ""
  say "| Tabela | Linhas antes | Linhas depois |"
  say "| --- | --- | --- |"
  LC_ALL=C join -a 1 -a 2 -e '-' -o '0,1.2,2.2' "$OUT/counts-before.txt" "$OUT/counts-after.txt" | while read -r table before after; do
    say "| \`$table\` | $before | $after |"
  done
fi
