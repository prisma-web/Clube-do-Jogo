import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import webpush from 'web-push';
import { DROPPED, fakeDatabase, type Answer } from '../fixtures/fake-database';

const SECRET = 'fictitious-s3cret-pw';
const LOST = 'connection lost:';
const CATALOG_ID = '11111111-1111-4111-8111-111111111111';
const GAME_ID = '22222222-2222-4222-8222-222222222222';

const urlOf = (port: number) => `postgresql://worker_login:${SECRET}@127.0.0.1:${port}/db`;

async function runWorker(script: string, args: string[], env: Record<string, string>) {
  const worker = spawn(
    process.execPath,
    ['--experimental-strip-types', fileURLToPath(new URL(`../../apps/${script}`, import.meta.url)), ...args],
    { env, timeout: 20_000, killSignal: 'SIGKILL' },
  );
  let output = '';
  for (const stream of [worker.stdout, worker.stderr]) stream.on('data', chunk => { output += chunk; });
  const [code] = await once(worker, 'close');
  assert.ok(!output.includes("Unhandled 'error' event"), 'the lost connection did not crash the process');
  for (const secret of [SECRET, 'worker_login']) assert.ok(!output.includes(secret), `the output does not show ${secret}`);
  return { code, output, lost: output.split('\n').filter(line => line.includes(LOST)) };
}

function dropAfterFirst(rows: Record<string, string>[] = []) {
  let first = true;
  return (): Answer => {
    const thenDrop = first;
    first = false;
    return { rows, thenDrop };
  };
}

test('a catalog worker command finishes when its idle connection drops', async t => {
  const { port } = await fakeDatabase(t, dropAfterFirst([{ state: 'queued', count: '3' }]));
  const { code, output, lost } = await runWorker('catalog-worker/src/cli.ts', ['status'], { CATALOG_DATABASE_URL: urlOf(port) });
  assert.equal(code, 0, output);
  assert.deepEqual(lost, [`Catalog connection lost: ${DROPPED}`]);
});

test('maintenance opens another connection when its idle one drops', async t => {
  const { port, state } = await fakeDatabase(t, dropAfterFirst());
  const { code, output, lost } = await runWorker('operations-worker/src/maintenance.ts', [], { APP_DATABASE_URL: urlOf(port) });
  assert.equal(code, 0, output);
  assert.match(output, /outbox_health/);
  assert.deepEqual(lost, [`App connection lost: ${DROPPED}`]);
  assert.equal(state.connections, 2);
});

test('the notification worker finishes when its idle connection drops', async t => {
  const { port } = await fakeDatabase(t, dropAfterFirst());
  const { publicKey, privateKey } = webpush.generateVAPIDKeys();
  const { code, output, lost } = await runWorker('operations-worker/src/notifications.ts', [], {
    APP_DATABASE_URL: urlOf(port),
    VAPID_SUBJECT: 'mailto:test@example.test',
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
  });
  assert.equal(code, 0, output);
  assert.deepEqual(lost, [`App connection lost: ${DROPPED}`]);
});

test('the metrics command fails with its own error when its connection drops', async t => {
  const { port } = await fakeDatabase(t, dropAfterFirst([{ pending: '0' }]));
  const { code, output, lost } = await runWorker('operations-worker/src/metrics.ts', [], { APP_DATABASE_URL: urlOf(port) });
  assert.equal(code, 1);
  assert.deepEqual(lost, [`App connection lost: ${DROPPED}`]);
  assert.match(output, /not queryable/);
});

async function mapGame(t: TestContext, dropCatalogAt: string) {
  const catalog = await fakeDatabase(t, sql => ({ rows: sql.includes('FROM catalog_index') ? [{ id: CATALOG_ID, title: 'Hades' }] : [] }));
  const statements: string[] = [];
  const app = await fakeDatabase(t, sql => {
    statements.push(sql);
    if (sql.includes(dropCatalogAt)) catalog.state.terminate();
    if (sql.includes('FOR UPDATE') && sql.includes('FROM games')) return { rows: [{ id: GAME_ID, title: 'Hades' }] };
    if (sql.includes('to_jsonb')) return { rows: [{ game: '{}' }] };
    if (sql.startsWith('SELECT game_id FROM catalog_game_links')) return { rows: [{ game_id: GAME_ID }] };
    return {};
  });
  const ran = await runWorker('operations-worker/src/map-catalog.ts', [CATALOG_ID, GAME_ID, '--apply'], {
    APP_DATABASE_URL: urlOf(app.port),
    CATALOG_DATABASE_URL: urlOf(catalog.port),
  });
  return { ...ran, statements };
}

test('mapping a game undoes the members link when the catalog connection drops before the commit', async t => {
  const { code, lost, statements } = await mapGame(t, 'to_jsonb');
  assert.equal(code, 1);
  assert.deepEqual(lost, [`Catalog connection lost: ${DROPPED}`]);
  assert.ok(!statements.includes('COMMIT'));
  assert.equal(statements.at(-1), 'ROLLBACK');
});

test('mapping a game says what was left undone when the catalog connection drops at the commit', async t => {
  const { code, output, statements } = await mapGame(t, 'COMMIT');
  assert.equal(code, 1);
  assert.ok(statements.includes('COMMIT'));
  assert.match(output, /Members now see the link, but visitors' link was not saved/);
});

test('a takedown changes nothing when the app connection drops before the commit', async t => {
  const app = await fakeDatabase(t, () => ({}));
  const statements: string[] = [];
  const catalog = await fakeDatabase(t, sql => {
    statements.push(sql);
    if (sql.startsWith('UPDATE media_manifests')) app.state.terminate();
    return { rows: sql.includes('FROM media_manifests') ? [{ object_key: 'cover.webp', game_id: GAME_ID, status: 'active' }] : [] };
  });
  const { code, lost } = await runWorker('catalog-worker/src/takedown.ts', ['cover.webp', 'rights', '--apply'], {
    APP_DATABASE_URL: urlOf(app.port),
    CATALOG_DATABASE_URL: urlOf(catalog.port),
    CATALOG_MEDIA_PUBLIC_URL: 'https://media.example.test',
    CATALOG_CDN_MODE: 'none',
  });
  assert.equal(code, 1);
  assert.deepEqual(lost, [`App connection lost: ${DROPPED}`]);
  assert.ok(!statements.includes('COMMIT'));
  assert.equal(statements.at(-1), 'ROLLBACK');
});
