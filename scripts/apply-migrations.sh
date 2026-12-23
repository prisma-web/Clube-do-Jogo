#!/usr/bin/env bash

set -euo pipefail

usage() {
  echo "Uso: NEON_DB_URL=... $0 plan|apply|baseline [--through VERSÃO] [--out DIR]" >&2
  exit 2
}

MODE="${1:-}"
[[ "$MODE" == plan || "$MODE" == apply || "$MODE" == baseline ]] || usage
shift
OUT=""
THROUGH=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --out) [[ $# -ge 2 ]] || usage; OUT="$2"; shift 2 ;;
    --through) [[ $# -ge 2 ]] || usage; THROUGH="$2"; shift 2 ;;
    *) usage ;;
  esac
done

if [[ "$MODE" == baseline ]]; then [[ "$THROUGH" =~ ^[0-9]{14}$ ]] || usage; else [[ -z "$THROUGH" ]] || usage; fi

DB_URL="${NEON_DB_URL:-}"
[[ -n "$DB_URL" ]] || { echo "NEON_DB_URL não está definido." >&2; exit 1; }
URL_FORMAT='^postgres(ql)?://([A-Za-z0-9._~!$&()*+,;=:-]|%[0-9A-Fa-f]{2})+@([A-Za-z0-9.-]+)([:/?]|$)'
[[ "$DB_URL" =~ $URL_FORMAT ]] || { echo "NEON_DB_URL precisa ser uma URL postgresql://usuário:senha@host/banco, com a senha codificada." >&2; exit 1; }
ENDPOINT="${BASH_REMATCH[3]%%.*}"
[[ "$ENDPOINT" != *-pooler ]] || { echo "NEON_DB_URL aponta para o pooler; use o host direto, sem -pooler." >&2; exit 1; }
while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_|NEON_)' || true)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIR="${CDJ_MIGRATIONS_DIR:-$ROOT/supabase/migrations}"
NEON="$ROOT/infra/neon-app"
GATE=(node "$ROOT/scripts/migrations-gate.mjs")
PSQL="${CDJ_PG_BIN:+$CDJ_PG_BIN/}psql"
LOCK_TIMEOUT="${CDJ_MIGRATION_LOCK_TIMEOUT:-2s}"
ATTEMPTS=10
OUT="${OUT:-$(mktemp -d "${TMPDIR:-/tmp}/cdj-migrations-XXXXXX")}"
mkdir -p "$OUT"
SUMMARY="$OUT/summary.md"
: > "$SUMMARY"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/cdj-migrations-work-XXXXXX")"

db() { "$PSQL" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=terse -d "$DB_URL" "$@"; }
read_only() { db -tA --single-transaction -c 'SET TRANSACTION READ ONLY' "$@"; }
say() { printf '%s\n' "$*" | tee -a "$SUMMARY"; }

finish() {
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then cat "$SUMMARY" >> "$GITHUB_STEP_SUMMARY"; fi
  rm -rf "$WORK"
  echo "> Resumo e evidências em $OUT"
}
trap finish EXIT

recorded_versions() {
  read_only -c 'SELECT version FROM app_migrations.history ORDER BY version'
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

body() { node "$ROOT/scripts/migrations-gate.mjs" body "$1"; }

neon_migration() {
  cat "$WORK/record.sql"
  body "$1" | perl -p "$NEON/rewrite.pl" | perl -0pe 's/\bREFERENCES\s+auth_compat\.users\b/REFERENCES public.profiles/gi'
}

neon_layer() {
  body "$NEON/002_detach_auth_users_fks.sql" &&
    body "$NEON/003_neon_profile_lifecycle.sql" &&
    body "$NEON/004_live_schema.sql"
}

echo "> Conferindo se o banco é o clube-app preparado (somente leitura)"
PREPARED="$(read_only -c "SELECT to_regclass('private.deleted_accounts') IS NOT NULL AND to_regprocedure('private.assured_uid()') IS NOT NULL AND to_regnamespace('supabase_migrations') IS NULL")" || {
  say "Não foi possível ler o banco (conexão, senha ou permissão). Nada foi aplicado."
  exit 1
}
[[ "$PREPARED" == t ]] || { say "Este banco não é o Neon clube-app preparado. Nada foi aplicado."; exit 1; }

echo "> Lendo o histórico de produção (somente leitura)"
HAS_HISTORY="$(read_only -c "SELECT to_regclass('app_migrations.history') IS NOT NULL")" || {
  say "Não foi possível ler o histórico (conexão, senha ou permissão). Nada foi aplicado."
  exit 1
}
case "$HAS_HISTORY" in
  t)
    recorded_versions > "$WORK/recorded-before.txt"
    HISTORY=(--applied "$WORK/recorded-before.txt")
    ;;
  f)
    : > "$WORK/recorded-before.txt"
    HISTORY=(--no-history)
    ;;
  *)
    say "Resposta inesperada ao ler o histórico: '$HAS_HISTORY'. Nada foi aplicado."
    exit 1
    ;;
esac

say "## Migrations ($MODE)"
say ""
say "Endpoint: \`$ENDPOINT\`"
say ""

if [[ "$MODE" == baseline ]]; then
  [[ "$HAS_HISTORY" == f ]] || { say "Produção já tem histórico ($(wc -l < "$WORK/recorded-before.txt" | tr -d ' ') versões). Nada foi gravado."; exit 1; }
  "${GATE[@]}" baseline --dir "$DIR" --through "$THROUGH" > "$OUT/baseline.sql" || { say "Baseline recusado pelo gate. Nada foi gravado."; exit 1; }
  db --single-transaction -f "$OUT/baseline.sql"
  say "Histórico criado com $(recorded_versions | wc -l | tr -d ' ') versões, até \`$THROUGH\`. O próximo \`apply\` aplica as posteriores."
  exit 0
fi

if ! "${GATE[@]}" plan --dir "$DIR" "${HISTORY[@]}" > "$OUT/pending.txt" 2> "$OUT/gate.log"; then
  cat "$OUT/gate.log" >&2
  say "Recusado pelo gate. Nada foi aplicado."
  if [[ -s "$OUT/gate.log" ]]; then
    say ""
    say '```'
    cat "$OUT/gate.log" >> "$SUMMARY"
    say '```'
  fi
  exit 1
fi
cat "$OUT/gate.log" >&2
mapfile -t PENDING < "$OUT/pending.txt"

if [[ ${#PENDING[@]} -eq 0 ]]; then
  say "Nada pendente; produção registra $(wc -l < "$WORK/recorded-before.txt" | tr -d ' ') versões."
  exit 0
fi

say "Pendentes:"
for file in "${PENDING[@]}"; do say "- \`$(basename "$file")\`"; done
[[ "$MODE" == plan ]] && exit 0

public_tables() {
  read_only -c "SELECT format('%s.%s', schemaname, tablename) FROM pg_tables WHERE schemaname = 'public'"
}

mapfile -t TOUCHED < <("${GATE[@]}" tables "${PENDING[@]}")
mapfile -t TABLES < <({ printf '%s\n' "${TOUCHED[@]}"; public_tables; } | sed "/^$/d" | LC_ALL=C sort -u)
count_rows "${TABLES[@]}" > "$WORK/counts-before.txt"

cat > "$WORK/record.sql" <<'SQL'
SET LOCAL lock_timeout = :'lock_timeout';
INSERT INTO app_migrations.history (version, name) VALUES (:'version', :'name');
SQL

NEON_LAYER="$(neon_layer)"
APPLIED=()
for file in "${PENDING[@]}"; do
  base="$(basename "$file" .sql)"
  version="${base%%_*}"
  echo "> Aplicando $base"
  neon_migration "$file" > "$WORK/$base.sql"
  attempt=1
  until db --single-transaction -v lock_timeout="$LOCK_TIMEOUT" -v version="$version" -v name="${base#*_}" \
      -f "$WORK/$base.sql" -c "$NEON_LAYER" 2>&1 | tee "$OUT/apply-$version.log"; do
    if [[ $attempt -lt $ATTEMPTS ]] && grep -qE 'due to lock timeout|deadlock detected' "$OUT/apply-$version.log"; then
      attempt=$((attempt + 1))
      echo "> Tabela em uso; nada ficou. Esperando 3 s e tentando de novo ($attempt de $ATTEMPTS)"
      sleep 3
      continue
    fi
    say ""
    say "Falhou em \`$base\`; a transação dele foi desfeita. Aplicadas antes da falha: ${APPLIED[*]:-nenhuma}."
    exit 1
  done
  APPLIED+=("$version")
done

recorded_versions > "$WORK/recorded-after.txt"
for version in "${APPLIED[@]}"; do
  grep -qx "$version" "$WORK/recorded-after.txt" || { say "A versão $version não ficou registrada."; exit 1; }
done
mapfile -t TABLES < <({ printf '%s\n' "${TABLES[@]}"; public_tables; } | sed "/^$/d" | LC_ALL=C sort -u)
count_rows "${TABLES[@]}" > "$WORK/counts-after.txt"

say ""
say "Aplicadas e registradas: ${APPLIED[*]}"
if [[ ${#TABLES[@]} -gt 0 ]]; then
  say ""
  say "| Tabela | Linhas antes | Linhas depois |"
  say "| --- | --- | --- |"
  LC_ALL=C join -a 1 -a 2 -e '-' -o '0,1.2,2.2' "$WORK/counts-before.txt" "$WORK/counts-after.txt" | while read -r table before after; do
    say "| \`$table\` | $before | $after |"
  done
fi
