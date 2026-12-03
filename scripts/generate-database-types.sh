#!/usr/bin/env bash

set -euo pipefail

MODE="write"
case "${1:-}" in
  "") ;;
  --check) MODE="check" ;;
  *) echo "Uso: $0 [--check]" >&2; exit 2 ;;
esac

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/packages/data/src/database.types.ts"
DB_URL="postgresql://postgres:postgres@127.0.0.1:54382/postgres"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/cdj-dbtypes-XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

while IFS= read -r name; do unset "$name"; done < <(compgen -e | grep -E '^(PG|DATABASE_URL|SUPABASE_)' || true)

psql "$DB_URL" -X -q -t -c "SELECT 1" >/dev/null || {
  echo "O stack Supabase local não responde em 127.0.0.1:54382. Suba-o e rode npm run db:local." >&2
  exit 1
}

echo "> Gerando tipos do schema public do stack local"
"$ROOT/node_modules/.bin/supabase" gen types typescript --db-url "$DB_URL" --schema public > "$WORK/generated.ts"
grep -q 'export type Database' "$WORK/generated.ts" || { echo "Saída do gerador inválida" >&2; exit 1; }

node -e '
  const fs = require("fs");
  const file = process.argv[1];
  const source = fs.readFileSync(file, "utf8");
  const start = source.indexOf("      local_bootstrap_history: {");
  if (start === -1) { process.exit(0); }
  const end = source.indexOf("\n      }\n", start) + "\n      }\n".length;
  fs.writeFileSync(file, source.slice(0, start) + source.slice(end));
' "$WORK/generated.ts"

if [[ "$MODE" == "check" ]]; then
  if diff -q "$OUT" "$WORK/generated.ts" >/dev/null; then
    echo "database.types.ts está atualizado."
  else
    echo "database.types.ts difere do schema local. Rode $0." >&2
    exit 1
  fi
else
  cp "$WORK/generated.ts" "$OUT"
  echo "> Gravado $OUT"
fi
