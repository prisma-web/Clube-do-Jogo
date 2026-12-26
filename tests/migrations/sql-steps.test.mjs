import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'cdj-sql-steps-'));
after(() => rmSync(work, { recursive: true, force: true }));

const STEPS = ['first.sql', 'seed:cycle-2026-07', 'middle.sql', 'last.sql'];
for (const step of STEPS) writeFileSync(join(work, step), `-- ${step}\n`);

function apply(broken, call) {
  return spawnSync('bash', ['-c', `
    set -euo pipefail
    source scripts/sql-steps.sh
    SQL_STEPS=(${STEPS.join(' ')})
    run() { local sql; sql="$(cat)"; [[ -z "$BROKEN" || "$sql" != *"$BROKEN"* ]]; }
    ${call}
    echo finished
  `], { cwd: root, encoding: 'utf8', env: { ...process.env, BROKEN: broken, STEPS_ROOT: work } });
}

const CALLS = {
  'on its own': 'apply_sql_steps "$STEPS_ROOT" run',
  'with a fallback after it': 'apply_sql_steps "$STEPS_ROOT" run || { echo stopped; exit 1; }',
};

for (const [name, call] of Object.entries(CALLS))
  test(`a broken step stops the run and is named, called ${name}`, () => {
    const healthy = apply('', call);
    assert.equal(healthy.status, 0, healthy.stderr);
    assert.match(healthy.stdout, /finished/);
    for (const [step, broken] of [['first.sql', 'first.sql'], ['seed:cycle-2026-07', '2026-07'], ['middle.sql', 'middle.sql'], ['last.sql', 'last.sql']]) {
      const { status, stdout, stderr } = apply(broken, call);
      assert.equal(status, 1, step);
      assert.match(stderr, new RegExp(`SQL step failed: ${step}`));
      assert.equal(stdout.trimEnd().split('\n').findLast((line) => line.startsWith('> ')), `> ${step}`);
      assert.doesNotMatch(stdout, /finished/);
    }
  });
