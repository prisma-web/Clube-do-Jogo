#!/usr/bin/env bash

set -euo pipefail

while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_|POSTGRES)' || true)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/sql-steps.sh
source "$ROOT/scripts/sql-steps.sh"
# shellcheck source=scripts/throwaway-postgres.sh
source "$ROOT/scripts/throwaway-postgres.sh"
PORT=55441
WORK="$(mktemp -d "${TMPDIR:-/tmp}/cdj-apply-e2e-XXXXXX")"
trap 'throwaway_pg_stop "$WORK"; rm -rf "$WORK"' EXIT

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK/sock" -p "$PORT" -U postgres -d postgres)
q() { "${PSQL[@]}" -tA -c "$1"; }
fail() { echo "FALHOU: $*" >&2; exit 1; }
expect() { [[ "$2" == "$3" ]] || fail "$1: esperado '$3', obtido '$2'"; echo "ok - $1"; }
run_apply() {
  local name="$1"
  shift
  set +e
  SUPABASE_DB_URL="${URL:-$THROWAWAY_PG_URL}" CDJ_MIGRATIONS_DIR="$WORK/migrations" "$ROOT/scripts/apply-migrations.sh" "$@" --out "$WORK/out-$name" > "$WORK/$name.log" 2>&1
  STATUS=$?
  set -e
  sed "s/^/    [$name] /" "$WORK/$name.log"
}
recorded() { q 'SELECT count(*) FROM supabase_migrations.schema_migrations'; }
add_migration() { printf '%s\n' "$2" > "$WORK/migrations/$1"; }
is_new() { local file; for file in "${NEW[@]}"; do [[ "$1" == "$file" ]] && return 0; done; return 1; }
table_signatures() {
  q "SELECT format('%I.%I', n.nspname, c.relname) || ' ' || md5(concat_ws('|',
      (SELECT string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull || ':' || coalesce(pg_get_expr(d.adbin, d.adrelid), ''), ',' ORDER BY a.attnum)
         FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
         WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped),
      (SELECT string_agg(conname || ':' || pg_get_constraintdef(oid), ',' ORDER BY conname) FROM pg_constraint WHERE conrelid = c.oid),
      (xpath('/row/h/text()', query_to_xml(format('SELECT md5(coalesce(string_agg(t::text, %L ORDER BY t::text), %L)) AS h FROM %s t', ',', '', c.oid::regclass), false, true, '')))[1]::text))
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') ORDER BY 1" | LC_ALL=C sort
}

BASE="${CDJ_MIGRATIONS_BASE:-origin/master}"
MERGE_BASE="$(git -C "$ROOT" merge-base "$BASE" HEAD)" || fail "não achei $BASE; defina CDJ_MIGRATIONS_BASE"
mapfile -t MIGRATIONS < <(find "$ROOT/supabase/migrations" -maxdepth 1 -name '*.sql' -printf '%f\n' | LC_ALL=C sort)
mapfile -t NEW < <({
  git -C "$ROOT" diff --name-only --diff-filter=A "$MERGE_BASE" -- supabase/migrations
  git -C "$ROOT" ls-files --others --exclude-standard -- supabase/migrations
} | grep '\.sql$' | xargs -rn1 basename | LC_ALL=C sort -u)
[[ ${#NEW[@]} -gt 0 ]] || NEW=("${MIGRATIONS[-1]}")
BASELINE_FILES=()
for file in "${MIGRATIONS[@]}"; do is_new "$file" || BASELINE_FILES+=("$file"); done
[[ ${#BASELINE_FILES[@]} -gt 0 ]] || fail "nenhuma migração antiga para o baseline"
mkdir -p "$WORK/migrations"
cp "$ROOT/supabase/migrations/"*.sql "$WORK/migrations/"

echo "> Postgres descartável em $WORK/sock; aplicando SQL_STEPS sem ${NEW[*]}"
throwaway_pg_start "$WORK" "$PORT"
throwaway_pg_supabase_stub "${PSQL[@]}" > /dev/null
for step in "${SQL_STEPS[@]}"; do
  [[ "$step" == supabase/migrations/* ]] && is_new "${step#supabase/migrations/}" && continue
  if [[ "$step" == seed:* ]]; then sql_step_seed "${step#seed:}" | "${PSQL[@]}" 2>/dev/null; else "${PSQL[@]}" < "$ROOT/$step" 2>/dev/null; fi
done

echo "> Sem conexão: erro de conexão, não baseline"
URL="postgresql://postgres@localhost:1/postgres?host=$(node -p 'encodeURIComponent(process.argv[1])' "$WORK/sock")" run_apply no-connection plan
expect "sem conexão sai com erro" "$STATUS" 1
grep -q 'Não foi possível ler o histórico' "$WORK/no-connection.log" || fail "sem conexão sem mensagem de conexão"
! grep -q 'Baseline it once' "$WORK/no-connection.log" || fail "sem conexão caiu no caminho de baseline"
echo "ok - sem conexão não sugere baseline"

echo "> Sem histórico: recusa com instruções de baseline"
run_apply no-history plan
expect "sem histórico sai com erro" "$STATUS" 1
grep -q 'Baseline it once' "$WORK/no-history.log" || fail "sem instrução de baseline"
echo "ok - imprime o SQL de baseline"

echo "> Baseline com todas as versões menos ${NEW[*]}"
"${PSQL[@]}" <<SQL
CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations (version text NOT NULL PRIMARY KEY, statements text[], name text);
INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES
$(for file in "${BASELINE_FILES[@]}"; do base="${file%.sql}"; echo "('${base%%_*}', '${base#*_}'),"; done | sed '$ s/,$//');
SQL
BASELINE="$(recorded)"

run_apply plan plan
expect "plan sai com sucesso" "$STATUS" 0
expect "plan lista as novas, em ordem" "$(xargs -n1 basename < "$WORK/out-plan/pending.txt" | paste -sd ' ')" "${NEW[*]}"
expect "plan não grava" "$(recorded)" "$BASELINE"

table_signatures > "$WORK/tables-before.txt"
run_apply apply apply
expect "apply sai com sucesso" "$STATUS" 0
AFTER=$((BASELINE + ${#NEW[@]}))
expect "apply registra cada nova" "$(recorded)" "$AFTER"
for file in "${NEW[@]}"; do
  base="${file%.sql}"
  expect "apply registra $base com nome" "$(q "SELECT name FROM supabase_migrations.schema_migrations WHERE version = '${base%%_*}'")" "${base#*_}"
done
table_signatures > "$WORK/tables-after.txt"
mapfile -t CHANGED < <(LC_ALL=C comm -3 "$WORK/tables-before.txt" "$WORK/tables-after.txt" | awk '{print $1}' | LC_ALL=C sort -u)
mapfile -t SUMMARY_ROWS < <(sed -n 's/^| .\([a-z_][^ ]*\). | [^ ]* | \([^ ]*\) |$/\1 \2/p' "$WORK/out-apply/summary.md")
for table in "${CHANGED[@]}"; do
  printf '%s\n' "${SUMMARY_ROWS[@]}" | grep -q "^$table " || fail "o resumo não conta $table, que a migração mudou"
done
echo "ok - o resumo conta as ${#CHANGED[@]} tabela(s) que a migração mudou: ${CHANGED[*]}"
for row in "${SUMMARY_ROWS[@]}"; do
  read -r table after <<< "$row"
  real="$(q "SELECT CASE WHEN to_regclass('$table') IS NULL THEN '-' ELSE (SELECT count(*)::text FROM $table) END")"
  [[ "$after" == "$real" ]] || fail "resumo diz $after linhas em $table; o banco tem $real"
done
echo "ok - as contagens do resumo batem com o banco (${#SUMMARY_ROWS[@]} tabela(s))"
mapfile -t EXTRA < <(find "$WORK/out-apply" -type f -printf '%f\n' | grep -Ev '^(summary\.md|pending\.txt|gate\.log|apply-[0-9]{14}\.log)$' || true)
[[ ${#EXTRA[@]} -eq 0 ]] || fail "evidência com arquivos inesperados: ${EXTRA[*]}"
! grep -rqF "$THROWAWAY_PG_URL" "$WORK/out-apply" || fail "a evidência contém a URL do banco"
echo "ok - a evidência tem só resumo, plano, gate e logs, sem a URL"

run_apply again apply
expect "segunda execução sai com sucesso" "$STATUS" 0
grep -q 'Nada pendente' "$WORK/again.log" || fail "segunda execução não foi no-op"
expect "segunda execução não grava" "$(recorded)" "$AFTER"

echo "> Lacuna no histórico"
GAP_VERSION="${BASELINE_FILES[0]%%_*}"
q "DELETE FROM supabase_migrations.schema_migrations WHERE version = '$GAP_VERSION'" > /dev/null
run_apply gap apply
expect "lacuna sai com erro" "$STATUS" 1
grep -q "history gap" "$WORK/gap.log" || fail "lacuna sem mensagem"
expect "lacuna não grava" "$(recorded)" "$((AFTER - 1))"
q "INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('$GAP_VERSION', 'restored')" > /dev/null

echo "> Tabela própria do teste"
add_migration 20991231000000_e2e_probe.sql $'CREATE TABLE public.e2e_probe (id int PRIMARY KEY, note text);\nINSERT INTO public.e2e_probe VALUES (1, \'a\'), (2, \'b\');'
run_apply probe apply
expect "tabela do teste aplicada" "$STATUS" 0
probe_column() { q "SELECT count(*) FROM information_schema.columns WHERE table_name = 'e2e_probe' AND column_name = '$1'"; }
version_recorded() { q "SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '$1'"; }

echo "> Arquivo destrutivo sem marcador"
add_migration 20991231000001_drop_probe_note.sql 'ALTER TABLE public.e2e_probe DROP COLUMN note;'
run_apply destructive apply
expect "destrutivo sai com erro" "$STATUS" 1
grep -q '\[drop-column\]' "$WORK/destructive.log" || fail "destrutivo sem regra"
expect "coluna continua" "$(probe_column note)" 1
expect "destrutivo não registrado" "$(version_recorded 20991231000001)" 0

echo "> Mesmo arquivo com marcador"
add_migration 20991231000001_drop_probe_note.sql $'-- ci: destructive-approved teste e2e em banco descartável\nALTER TABLE public.e2e_probe DROP COLUMN note;'
run_apply approved apply
expect "aprovado sai com sucesso" "$STATUS" 0
expect "coluna removida" "$(probe_column note)" 0
expect "aprovado registrado" "$(version_recorded 20991231000001)" 1
grep -qxF "| \`public.e2e_probe\` | 2 | 2 |" "$WORK/out-approved/summary.md" || fail "resumo sem contagem de public.e2e_probe"
echo "ok - resumo com linhas antes e depois"

echo "> Falha no meio de um arquivo com BEGIN/COMMIT desfaz tudo"
add_migration 20991231000002_broken.sql $'BEGIN;\nALTER TABLE public.e2e_probe ADD COLUMN extra int;\nSELECT 1 / 0;\nCOMMIT;'
run_apply broken apply
expect "quebrado sai com erro" "$STATUS" 1
expect "coluna do quebrado não ficou" "$(probe_column extra)" 0
expect "quebrado não registrado" "$(version_recorded 20991231000002)" 0

add_migration 20991231000002_broken.sql $'BEGIN;\nALTER TABLE public.e2e_probe ADD COLUMN extra int;\nCOMMIT;'
run_apply fixed apply
expect "corrigido sai com sucesso" "$STATUS" 0
expect "corrigido registrado" "$(version_recorded 20991231000002)" 1
expect "coluna do corrigido existe" "$(probe_column extra)" 1

echo "Todos os cenários passaram."
