import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DROPPED, fakeDatabase, listen } from '../fixtures/fake-database';

const SECRET = 'fictitious-s3cret-pw';
const LOST = 'Catalog connection lost:';
const STUDIO = fileURLToPath(new URL('../../apps/catalog-studio/src/server.ts', import.meta.url));

async function freePort() {
  const server = net.createServer();
  const port = await listen(server);
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function openStudio(t: TestContext) {
  const { port: databasePort, state } = await fakeDatabase(t, sql => sql.includes('pg_advisory_xact_lock') ? 'drop' : { rows: [{ one: '1' }] });
  const bin = await mkdtemp(join(tmpdir(), 'studio-bin-'));
  await writeFile(join(bin, 'codex'), '#!/bin/sh\necho codex-test\n', { mode: 0o755 });
  const port = await freePort();
  const studio = spawn(process.execPath, ['--experimental-strip-types', STUDIO], {
    env: {
      PATH: bin,
      CATALOG_STUDIO_LOCAL: 'true',
      CATALOG_STUDIO_PORT: String(port),
      CATALOG_DATABASE_URL: `postgresql://studio_login:${SECRET}@127.0.0.1:${databasePort}/cgdb`,
    },
  });
  const exited = once(studio, 'close');
  t.after(async () => {
    studio.kill('SIGKILL');
    await exited;
    await rm(bin, { recursive: true });
  });
  let output = '';
  const printed = (text: string) => new Promise<void>(resolve => {
    const check = () => { if (output.includes(text)) resolve(); };
    studio.stdout.on('data', check);
    studio.stderr.on('data', check);
    check();
  });
  for (const stream of [studio.stdout, studio.stderr]) stream.on('data', chunk => { output += chunk; });
  const until = async (text: string) => {
    await Promise.race([printed(text), exited]);
    assert.equal(studio.exitCode, null, `the Studio exited:\n${output}`);
  };
  await until('catalog_studio_ready');
  return {
    state,
    until,
    lostLines: () => output.split('\n').filter(line => line.includes(LOST)),
    output: () => output,
    ready: async () => (await fetch(`http://127.0.0.1:${port}/health/ready`)).status,
    addGame: () => fetch(`http://127.0.0.1:${port}/api/games`, {
      method: 'POST',
      headers: { authorization: 'Bearer local-catalog-operator' },
      body: JSON.stringify({ title: 'Hades' }),
    }),
  };
}

test('the Studio stays up when the database drops an idle connection', { timeout: 30_000 }, async t => {
  const studio = await openStudio(t);
  assert.equal(await studio.ready(), 200);
  assert.equal(studio.state.connections, 1);

  studio.state.terminate();
  await studio.until(LOST);

  for (const secret of [SECRET, 'studio_login']) assert.ok(!studio.output().includes(secret), `the log does not show ${secret}`);
  assert.equal(await studio.ready(), 200);
  assert.equal(studio.state.connections, 2);
  assert.deepEqual(studio.lostLines(), [`${LOST} ${DROPPED}`]);
});

test('the Studio answers the request and stays up when the database drops a connection inside a transaction', { timeout: 30_000 }, async t => {
  const studio = await openStudio(t);
  const [response] = await Promise.all([studio.addGame().catch(() => null), studio.until(LOST)]);

  assert.equal(response?.status, 500);
  assert.ok(!studio.output().includes(SECRET), 'the log does not show the password');
  assert.equal(await studio.ready(), 200);
  assert.equal(studio.state.connections, 2);
});

test('the Studio stays up when the database drops a connection as soon as it opens', { timeout: 30_000 }, async t => {
  const studio = await openStudio(t);
  studio.state.dropNextAtStart = true;
  const [response] = await Promise.all([studio.addGame().catch(() => null), studio.until(LOST)]);

  assert.equal(response?.status, 500);
  assert.equal(await studio.ready(), 200);
  assert.equal(studio.state.connections, 2);
});
