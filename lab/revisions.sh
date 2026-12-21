#!/usr/bin/env bash
set -euo pipefail
if (( $# == 0 )); then set -- .; fi
for dir in "$@"; do
  changes=$(git -C "$dir" status --porcelain --untracked-files=normal)
  if [[ -n $changes ]]; then
    echo "Local changes in $dir. Commit before verifying the candidate." >&2
    exit 1
  fi
  echo "$dir $(git -C "$dir" rev-parse --verify HEAD)"
done
