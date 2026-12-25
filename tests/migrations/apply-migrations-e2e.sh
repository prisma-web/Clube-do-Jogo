#!/usr/bin/env bash

set -euo pipefail

while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_|POSTGRES)' || true)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=scripts/sql-steps.sh
source "$ROOT/scripts/sql-steps.sh"
# shellcheck source=scripts/throwaway-postgres.sh
source "$ROOT/scripts/throwaway-postgres.sh"
# shellcheck source=scripts/throwaway-neon.sh
source "$ROOT/scripts/throwaway-neon.sh"
PORT=55441
WORK="$(mktemp -d "${TMPDIR:-/tmp}/cdj-apply-e2e-XXXXXX")"
trap 'throwaway_pg_stop "$WORK"; rm -rf "$WORK"' EXIT

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK/sock" -p "$PORT" -U neondb_owner -d neondb)
q() { "${PSQL[@]}" -tA -c "$1"; }
fail() { echo "FALHOU: $*" >&2; exit 1; }
expect() { [[ "$2" == "$3" ]] || fail "$1: esperado '$3', obtido '$2'"; echo "ok - $1"; }
run_apply() {
  local name="$1"
  shift
  set +e
  NEON_DB_URL="${URL:-$OWNER_URL}" CDJ_MIGRATIONS_DIR="$WORK/migrations" "${APPLY:-$ROOT/scripts/apply-migrations.sh}" "$@" --out "$WORK/out-$name" > "$WORK/$name.log" 2>&1
  STATUS=$?
  set -e
  sed "s/^/    [$name] /" "$WORK/$name.log"
}
recorded() { q 'SELECT count(*) FROM app_migrations.history'; }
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

echo "> Neon descartável em $WORK/sock; install.sh sem ${NEW[*]}"
mkdir -p "$WORK/tree/infra" "$WORK/tree/supabase/migrations"
cp -R "$ROOT/scripts" "$WORK/tree/scripts"
cp -R "$ROOT/infra/neon-app" "$ROOT/infra/app-db" "$WORK/tree/infra/"
for file in "${BASELINE_FILES[@]}"; do cp "$ROOT/supabase/migrations/$file" "$WORK/tree/supabase/migrations/"; done
throwaway_neon_start "$ROOT" "$WORK" "$PORT"
throwaway_neon_install "$WORK/tree" neondb "$WORK/install.log"
OWNER_URL="$(throwaway_neon_url neondb neondb_owner)"

echo "> Sem conexão: erro de conexão, não baseline"
URL="postgresql://postgres@localhost:1/postgres?host=$(node -p 'encodeURIComponent(process.argv[1])' "$WORK/sock")" run_apply no-connection plan
expect "sem conexão sai com erro" "$STATUS" 1
grep -q 'Não foi possível ler o banco' "$WORK/no-connection.log" || fail "sem conexão sem mensagem de conexão"
! grep -q 'Baseline it once' "$WORK/no-connection.log" || fail "sem conexão caiu no caminho de baseline"
echo "ok - sem conexão não sugere baseline"

echo "> Sem histórico: recusa com instruções de baseline"
run_apply no-history plan
expect "sem histórico sai com erro" "$STATUS" 1
grep -q 'Baseline it once' "$WORK/no-history.log" || fail "sem instrução de baseline"
echo "ok - manda rodar o baseline"

echo "> Banco que não é o clube-app preparado"
URL="$(throwaway_neon_url postgres neondb_owner)" run_apply other-database plan
expect "outro banco sai com erro" "$STATUS" 1
grep -q 'não é o Neon clube-app preparado' "$WORK/other-database.log" || fail "outro banco sem mensagem"

echo "> Endereço com pooler ou fora do formato de URL"
URL="postgresql://neondb_owner:segredo@ep-teste-pooler.example.invalid/neondb" run_apply pooler plan
expect "pooler sai com erro" "$STATUS" 1
grep -q 'sem -pooler' "$WORK/pooler.log" || fail "pooler sem mensagem"
URL="host=ep-teste.example.invalid password=segredo" run_apply not-a-url plan
expect "endereço que não é URL sai com erro" "$STATUS" 1
for password in 'segr/edo' 'abc@segredo' 'seg%redo'; do
  URL="postgresql://neondb_owner:$password@127.0.0.1:1/neondb" run_apply raw-password plan
  expect "senha sem codificação sai com erro" "$STATUS" 1
  ! grep -qE 'segr|segredo|redo' "$WORK/raw-password.log" || fail "parte da senha apareceu na saída"
done
! grep -q 'segredo' "$WORK/pooler.log" "$WORK/not-a-url.log" || fail "a senha apareceu na saída"
echo "ok - a recusa não mostra a senha"

echo "> Baseline com todas as versões menos ${NEW[*]}"
LAST="${BASELINE_FILES[-1]}"
run_apply baseline-unknown baseline --through 20000101000000
expect "baseline com versão desconhecida sai com erro" "$STATUS" 1
expect "baseline recusado não cria histórico" "$(q "SELECT to_regnamespace('app_migrations') IS NULL")" t
run_apply baseline baseline --through "${LAST%%_*}"
expect "baseline sai com sucesso" "$STATUS" 0
run_apply baseline-twice baseline --through "${LAST%%_*}"
expect "segundo baseline sai com erro" "$STATUS" 1
expect "a API não enxerga o histórico" "$(q "SELECT bool_or(has_schema_privilege(r, 'app_migrations', 'USAGE')) FROM unnest(ARRAY['anon', 'anonymous', 'authenticated', 'service_role', 'authenticator']) r")" f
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
  expect "apply registra $base com nome" "$(q "SELECT name FROM app_migrations.history WHERE version = '${base%%_*}'")" "${base#*_}"
done
expect "resolve_link passa pela camada do Neon" \
  "$(q "SELECT prosecdef AND pg_get_functiondef(oid) LIKE '%private.assured_uid()%' FROM pg_proc WHERE oid = 'public.resolve_link(text,text)'::regprocedure")" t
expect "resolve_link responde depois da camada" "$(q "SELECT public.resolve_link('perfil', '00000000-0000-4000-8000-000000000001') IS NULL")" t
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
! grep -rqF "$OWNER_URL" "$WORK/out-apply" || fail "a evidência contém a URL do banco"
echo "ok - a evidência tem só resumo, plano, gate e logs, sem a URL"

run_apply again apply
expect "segunda execução sai com sucesso" "$STATUS" 0
grep -q 'Nada pendente' "$WORK/again.log" || fail "segunda execução não foi no-op"
expect "segunda execução não grava" "$(recorded)" "$AFTER"

echo "> Lacuna no histórico"
GAP_VERSION="${BASELINE_FILES[0]%%_*}"
q "DELETE FROM app_migrations.history WHERE version = '$GAP_VERSION'" > /dev/null
run_apply gap apply
expect "lacuna sai com erro" "$STATUS" 1
grep -q "history gap" "$WORK/gap.log" || fail "lacuna sem mensagem"
expect "lacuna não grava" "$(recorded)" "$((AFTER - 1))"
q "INSERT INTO app_migrations.history (version, name) VALUES ('$GAP_VERSION', 'restored')" > /dev/null

echo "> Tabela própria do teste"
add_migration 20991231000000_e2e_probe.sql $'CREATE TABLE public.e2e_probe (id int PRIMARY KEY, note text);\nINSERT INTO public.e2e_probe VALUES (1, \'a\'), (2, \'b\');'
run_apply probe apply
expect "tabela do teste aplicada" "$STATUS" 0
probe_column() { q "SELECT count(*) FROM information_schema.columns WHERE table_name = 'e2e_probe' AND column_name = '$1'"; }
version_recorded() { q "SELECT count(*) FROM app_migrations.history WHERE version = '$1'"; }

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

echo "> Função que lê auth.uid(): reescrita e coberta pelo 003 na mesma transação"
add_migration 20991231000003_uid_reader.sql $'BEGIN;\nCREATE FUNCTION public.e2e_reader() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT auth.uid() $$;\nCREATE TABLE public.e2e_owned (user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);\nALTER TABLE public.e2e_owned ENABLE ROW LEVEL SECURITY;\nCOMMIT;'
run_apply uid apply
expect "função com auth.uid() aplicada" "$STATUS" 0
expect "função lê a sessão garantida" "$(q "SELECT prosrc LIKE '%private.assured_uid()%' AND prosrc NOT LIKE '%auth_compat.uid()%' FROM pg_proc WHERE proname = 'e2e_reader'")" t
expect "FK de auth.users aponta para profiles" "$(q "SELECT confrelid::regclass FROM pg_constraint WHERE conrelid = 'public.e2e_owned'::regclass AND contype = 'f'")" profiles
expect "tabela nova ganhou a guarda de conta excluída" "$(q "SELECT count(*) > 0 FROM pg_trigger WHERE tgrelid = 'public.e2e_owned'::regclass AND tgname LIKE 'neon_live_actor%'")" t

echo "> Leitura longa em games: a migração solta as travas, espera e tenta de novo"
add_migration 20991231000007_busy_table.sql 'CREATE TABLE public.e2e_busy (id int);
ALTER TABLE public.e2e_busy ENABLE ROW LEVEL SECURITY;'
q 'BEGIN; SELECT count(*) FROM public.games; SELECT pg_sleep(4); COMMIT;' > /dev/null &
READER=$!
sleep 1
CDJ_MIGRATION_LOCK_TIMEOUT=500ms run_apply busy apply
wait "$READER"
expect "migração passa depois da leitura longa" "$STATUS" 0
grep -q 'tentando de novo' "$WORK/busy.log" || fail "não houve nova tentativa"
expect "migração concorrente registrada uma vez" "$(version_recorded 20991231000007)" 1

echo "> O 003 recusa: a migração inteira volta atrás"
add_migration 20991231000008_no_rls.sql 'CREATE TABLE public.e2e_no_rls (user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);'
run_apply no-rls apply
expect "tabela sem RLS sai com erro" "$STATUS" 1
expect "tabela recusada não ficou" "$(q "SELECT to_regclass('public.e2e_no_rls') IS NULL")" t
expect "recusada não registrada" "$(version_recorded 20991231000008)" 0

rm "$WORK/migrations/20991231000008_no_rls.sql"

echo "> Leitura de auth.users que o Neon não tem: recusada, nunca trocada por profiles"
add_migration 20991231000009_reads_auth_users.sql "CREATE FUNCTION public.e2e_reads_users() RETURNS jsonb LANGUAGE plpgsql AS \$\$ BEGIN RETURN (SELECT raw_user_meta_data FROM auth.users LIMIT 1); END \$\$;"
run_apply auth-users apply
expect "função que lê auth.users sai com erro" "$STATUS" 1
expect "função recusada não ficou" "$(q "SELECT to_regproc('public.e2e_reads_users') IS NULL")" t
expect "leitura de auth.users não registrada" "$(version_recorded 20991231000009)" 0
rm "$WORK/migrations/20991231000009_reads_auth_users.sql"

echo "> Camada do Neon que não pode ser montada: nada é aplicado"
mkdir -p "$WORK/broken-layer"
cp -R "$ROOT/scripts" "$ROOT/infra" "$WORK/broken-layer/"
{ echo 'BEGIN; SELECT 1;'; cat "$ROOT/infra/neon-app/002_detach_auth_users_fks.sql"; echo 'SELECT 1; COMMIT;'; } > "$WORK/broken-layer/infra/neon-app/002_detach_auth_users_fks.sql"
add_migration 20991231000010_broken_layer.sql 'CREATE FUNCTION public.e2e_broken_layer() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;'
APPLY="$WORK/broken-layer/scripts/apply-migrations.sh" run_apply broken-layer apply
expect "camada quebrada sai com erro" "$STATUS" 1
expect "camada quebrada não registra" "$(version_recorded 20991231000010)" 0
rm "$WORK/migrations/20991231000010_broken_layer.sql"

echo "> Função que o 002 redefine: recusada antes de aplicar"
add_migration 20991231000011_session_rule.sql "CREATE OR REPLACE FUNCTION public.session_assured() RETURNS boolean LANGUAGE sql STABLE AS \$\$ SELECT false \$\$;"
run_apply neon-layer apply
expect "função da camada do Neon sai com erro" "$STATUS" 1
grep -q 'neon-layer-updated' "$WORK/neon-layer.log" || fail "recusa sem dizer como seguir"
expect "função da camada não registrada" "$(version_recorded 20991231000011)" 0

echo "Todos os cenários passaram."
