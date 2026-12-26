import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'cdj-pg-install-'));
after(() => rmSync(work, { recursive: true, force: true }));

const command = (path, body) => {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
};
mkdirSync(join(work, 'extension'));
writeFileSync(join(work, 'extension', 'probe.control'), '');
for (const name of ['initdb', 'pg_ctl', 'postgres']) {
  mkdirSync(join(work, 'package/native/bin'), { recursive: true });
  command(join(work, 'package/native/bin', name), 'exit 0');
}
mkdirSync(join(work, 'package/native/share/postgresql/extension'), { recursive: true });
writeFileSync(join(work, 'package/native/pg-symlinks.json'), '[]');
mkdirSync(join(work, 'commands'));
command(join(work, 'commands/npm'), `[[ "$BROKEN" != npm ]] || exit 1; tar czf fake.tgz -C '${work}' package`);
for (const name of ['tar', 'chmod', 'cp', 'node'])
  command(join(work, 'commands', name), `[[ "$BROKEN" != ${name} ]] || exit 1; PATH="\${PATH#*:}" exec ${name} "$@"`);

const CALLS = {
  'on its own': 'throwaway_pg_install "$EXTENSION"',
  'with a fallback after it': 'throwaway_pg_install "$EXTENSION" || exit 1',
  'inside a condition': 'if ! throwaway_pg_install "$EXTENSION"; then exit 1; fi',
};

for (const [name, call] of Object.entries(CALLS))
  test(`a Postgres install that breaks halfway is not kept, called ${name}`, () => {
    for (const broken of ['npm', 'tar', 'node', 'chmod', 'cp']) {
      const cache = mkdtempSync(join(work, 'cache-'));
      const install = (BROKEN) => spawnSync('bash', ['-c', `set -euo pipefail; source scripts/throwaway-postgres.sh; ${call}; ls "$THROWAWAY_PG_BIN/../share/postgresql/extension"`], {
        cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${join(work, 'commands')}:${process.env.PATH}`, XDG_CACHE_HOME: cache, EXTENSION: join(work, 'extension'), BROKEN },
      });
      assert.equal(install(broken).status, 1, broken);
      assert.deepEqual(readdirSync(join(cache, 'clube-do-jogo')), [], broken);
      const next = install('');
      assert.equal(next.status, 0, next.stderr);
      assert.match(next.stdout, /probe\.control/);
    }
  });
