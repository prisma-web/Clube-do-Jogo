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
  SUPABASE_DB_URL="$THROWAWAY_PG_URL" CDJ_MIGRATIONS_DIR="$WORK/migrations" "$ROOT/scripts/apply-migrations.sh" "$@" --out "$WORK/out-$name" > "$WORK/$name.log" 2>&1
  STATUS=$?
  set -e
  sed "s/^/    [$name] /" "$WORK/$name.log"
}
recorded() { q 'SELECT count(*) FROM supabase_migrations.schema_migrations'; }
add_migration() { printf '%s\n' "$2" > "$WORK/migrations/$1"; }

mapfile -t MIGRATIONS < <(find "$ROOT/supabase/migrations" -maxdepth 1 -name '*.sql' -printf '%f\n' | LC_ALL=C sort)
NEWEST="${MIGRATIONS[-1]}"
NEWEST_VERSION="${NEWEST%%_*}"
mkdir -p "$WORK/migrations"
cp "$ROOT/supabase/migrations/"*.sql "$WORK/migrations/"

echo "> Postgres descartável em $WORK/sock; aplicando SQL_STEPS sem $NEWEST"
throwaway_pg_start "$WORK" "$PORT"
throwaway_pg_supabase_stub "${PSQL[@]}" > /dev/null
for step in "${SQL_STEPS[@]}"; do
  [[ "$step" == "supabase/migrations/$NEWEST" ]] && continue
  if [[ "$step" == seed:* ]]; then sql_step_seed "${step#seed:}" | "${PSQL[@]}" 2>/dev/null; else "${PSQL[@]}" < "$ROOT/$step" 2>/dev/null; fi
done

echo "> Sem histórico: recusa com instruções de baseline"
run_apply no-history plan
expect "sem histórico sai com erro" "$STATUS" 1
grep -q 'Baseline it once' "$WORK/no-history.log" || fail "sem instrução de baseline"
echo "ok - imprime o SQL de baseline"

echo "> Baseline com todas as versões menos $NEWEST_VERSION"
"${PSQL[@]}" <<SQL
CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations (version text NOT NULL PRIMARY KEY, statements text[], name text);
INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES
$(for file in "${MIGRATIONS[@]:0:${#MIGRATIONS[@]}-1}"; do base="${file%.sql}"; echo "('${base%%_*}', '${base#*_}'),"; done | sed '$ s/,$//');
SQL
BASELINE="$(recorded)"

run_apply plan plan
expect "plan sai com sucesso" "$STATUS" 0
expect "plan lista só a mais nova" "$(cat "$WORK/out-plan/pending.txt" | xargs -n1 basename)" "$NEWEST"
expect "plan não grava" "$(recorded)" "$BASELINE"

run_apply apply apply
expect "apply sai com sucesso" "$STATUS" 0
expect "apply registra uma versão" "$(recorded)" "$((BASELINE + 1))"
expect "apply registra a mais nova com nome" "$(q "SELECT name FROM supabase_migrations.schema_migrations WHERE version = '$NEWEST_VERSION'")" "$(basename "${NEWEST#*_}" .sql)"
[[ -s "$WORK/out-apply/schema-before.sql" ]] || fail "sem dump do schema"
echo "ok - dump do schema gravado"
expect "resumo conta cada tabela tocada" "$(grep -c '^| `public\.' "$WORK/out-apply/summary.md" || true)" "$(node "$ROOT/scripts/migrations-gate.mjs" tables "$WORK/migrations/$NEWEST" | wc -l)"

run_apply again apply
expect "segunda execução sai com sucesso" "$STATUS" 0
grep -q 'Nada pendente' "$WORK/again.log" || fail "segunda execução não foi no-op"
expect "segunda execução não grava" "$(recorded)" "$((BASELINE + 1))"

echo "> Lacuna no histórico"
GAP_VERSION="${MIGRATIONS[-3]%%_*}"
q "DELETE FROM supabase_migrations.schema_migrations WHERE version = '$GAP_VERSION'" > /dev/null
run_apply gap apply
expect "lacuna sai com erro" "$STATUS" 1
grep -q "history gap" "$WORK/gap.log" || fail "lacuna sem mensagem"
expect "lacuna não grava" "$(recorded)" "$BASELINE"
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
