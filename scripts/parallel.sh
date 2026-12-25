#!/usr/bin/env bash
set -uo pipefail
logs="$(mktemp -d)"
limit="${PARALLEL_LIMIT:-5m}"
timeout="$(command -v timeout || command -v gtimeout || true)"
export logs limit timeout
printf '%s\0' "$@" | xargs -0 -n 1 -P 2 bash -c '
  log="$(mktemp "$logs/XXXXXX")"
  start=$SECONDS
  echo "Started: $1"
  ${timeout:+"$timeout" -k 10 "$limit"} bash -c "$1" > "$log" 2>&1
  status=$?
  reason="failed with exit code $status"
  [[ -n "$timeout" && $status -eq 124 ]] && reason="stopped after the limit of $limit"
  { echo "::group::$1 (exit $status, $((SECONDS - start))s)"; cat "$log"; echo; echo "::endgroup::"; [[ $status -eq 0 ]] || echo "::error::$1 $reason"; } > "$log.out"
  cat "$log.out"
  exit $((status > 0))
' _
