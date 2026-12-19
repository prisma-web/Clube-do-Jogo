#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/.." && pwd)
exec bash "$here/runner.sh" "$root" "$here/steps.sh" "$root/evidence"
