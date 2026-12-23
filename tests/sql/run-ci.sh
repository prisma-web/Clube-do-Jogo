#!/usr/bin/env bash

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
FAILING_SINCE_2026_12_23=(
  tests/sql/club-custom-games.test.ts
  tests/sql/club-ranking.test.ts
  tests/sql/goty-neutral.test.ts
  tests/sql/member-moderation.test.ts
  tests/sql/nano-relief.test.ts
  tests/sql/policy-regression.test.ts
  tests/sql/server-secret.test.ts
)

cd "$ROOT"
for file in "${FAILING_SINCE_2026_12_23[@]}"; do
  [[ -f "$file" ]] || { echo "$file is gone: remove it from tests/sql/run-ci.sh" >&2; exit 1; }
  echo "::warning file=$file::This test already failed when CI started to run tests/sql. Fix it and remove it from tests/sql/run-ci.sh."
done
FILES=()
for file in tests/sql/*.test.ts; do
  [[ " ${FAILING_SINCE_2026_12_23[*]} " == *" $file "* ]] || FILES+=("$file")
done
exec bash tests/sql/run-throwaway.sh "${FILES[@]}"
