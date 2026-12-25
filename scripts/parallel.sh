#!/usr/bin/env bash
set -uo pipefail
logs="$(mktemp -d)"
export logs
printf '%s\0' "$@" | xargs -0 -n 1 -P 2 bash -c '
  log="$(mktemp "$logs/XXXXXX")"
  start=$SECONDS
  bash -c "$1" > "$log" 2>&1
  status=$?
  { echo "::group::$1 (exit $status, $((SECONDS - start))s)"; cat "$log"; echo "::endgroup::"; [[ $status -eq 0 ]] || echo "::error::$1 failed"; } > "$log.out"
  cat "$log.out"
  exit $((status > 0))
' _
