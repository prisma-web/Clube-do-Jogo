#!/usr/bin/env bash
set -euo pipefail
allowed=(PATH HOME USER LOGNAME SHELL LANG LC_ALL TZ TMPDIR TERM CI XDG_RUNTIME_DIR XDG_CONFIG_HOME XDG_CACHE_HOME XDG_DATA_HOME DOCKER_HOST DOCKER_CONFIG DOCKER_CONTEXT SSH_AUTH_SOCK LAB_IOS_HOST JAVA_HOME ANDROID_HOME ANDROID_AVD_HOME PLAYWRIGHT_CHROMIUM_PATH PLAYWRIGHT_BROWSERS_PATH)
ambient=$(compgen -e | grep -vxE "$(IFS='|'; echo "${allowed[*]}")|PWD|OLDPWD|SHLVL|_" || true)
if [[ -n $ambient || -n $(declare -F) ]]; then
  keep=()
  for name in "${allowed[@]}"; do
    if [[ -v $name ]]; then keep+=("$name=${!name}"); fi
  done
  exec env -i "${keep[@]}" bash --noprofile --norc "$0" "$@"
fi
here=$(cd "$(dirname "$0")" && pwd)
if (( $# != 3 )); then
  echo "Usage: runner.sh <checkout> <step table> <evidence root>. Run npm run lab:verify instead." >&2
  exit 2
fi
root=$1
table=$2
evidence_root=$3
cd "$root"

if ! changes=$(git -C "$root" status --porcelain --untracked-files=normal) || [[ -n $changes ]]; then
  echo "Uncommitted changes in $root. Commit before verifying the candidate." >&2
  printf '%s\n' "$changes" | head -20 >&2
  exit 2
fi

# shellcheck source=steps.sh
source "$table"

export LAB_RUN_ID
LAB_RUN_ID=$(node -p 'Date.now().toString(36).slice(-8) + Math.random().toString(36).slice(2, 4).padEnd(2, "0")')
export EVIDENCE
EVIDENCE="$evidence_root/$(date -u +%Y%m%d-%H%M%S)-$LAB_RUN_ID"
mkdir -p "$(dirname "$EVIDENCE")"
mkdir "$EVIDENCE"
echo "Evidence in $EVIDENCE"
started=$(date +%s)

echo 'FAIL' > "$EVIDENCE/verdict.txt"
bash "$here/revisions.sh" . > "$EVIDENCE/revisions.txt"
node "$here/machine.mjs" > "$EVIDENCE/machine.json"

failed=0
step() {
  local label=$1 command=$2
  if (( failed )); then
    echo "SKIP $label" | tee -a "$EVIDENCE/steps.txt"
    return
  fi
  echo "Running $label"
  local begin
  begin=$(date +%s)
  if {
    printf '$ %s\n' "$command"
    if ! changes=$(git status --porcelain --untracked-files=normal) || [[ -n $changes ]]; then
      echo "The checkout changed during the run, so this step did not start:"
      printf '%s\n' "$changes" | head -20
      false
    else
      bash --noprofile --norc -c "$command"
    fi
  } > "$EVIDENCE/$label.log" 2>&1; then
    echo "PASS $label" | tee -a "$EVIDENCE/steps.txt"
  else
    echo "FAIL $label" | tee -a "$EVIDENCE/steps.txt"
    tail -15 "$EVIDENCE/$label.log"
    failed=1
  fi
  echo "$label $(( $(date +%s) - begin ))" >> "$EVIDENCE/timings.txt"
}

for entry in "${lab_steps[@]}"; do
  step "${entry%% *}" "${entry#* }"
done
echo "total $(( $(date +%s) - started ))" >> "$EVIDENCE/timings.txt"

bash --noprofile --norc -c "$lab_report" > "$EVIDENCE/report.log" 2>&1 || failed=1
bash --noprofile --norc -c "$lab_audit" > "$EVIDENCE/quality.json" || failed=1
if (( failed == 0 )); then
  echo 'PASS' > "$EVIDENCE/verdict.txt"
fi
printf '\nOverall: %s\n' "$(cat "$EVIDENCE/verdict.txt")" >> "$EVIDENCE/report.md"
cat "$EVIDENCE/quality.json"
echo "Verdict: $(cat "$EVIDENCE/verdict.txt") ($EVIDENCE)"
exit "$failed"
