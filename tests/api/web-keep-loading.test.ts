import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepLoading, reloadWhenGone } from '../../apps/web/src/lib/keep-loading';

const lost = () => Object.assign(new Error('Failed to load chunk'), { name: 'ChunkLoadError' });

test('a layer lost to the network loads once the connection returns', async () => {
  let tries = 0;
  const load = keepLoading(async () => {
    tries += 1;
    if (tries < 3) throw lost();
    return 'layer';
  }, 0);
  assert.equal(await load(), 'layer');
  assert.equal(tries, 3);
});

test('a layer that is broken fails instead of loading forever', async () => {
  let tries = 0;
  const load = keepLoading(async () => {
    tries += 1;
    throw new TypeError('broken module');
  }, 0);
  await assert.rejects(load(), /broken module/);
  assert.equal(tries, 1);
});

test('each lost try checks whether the chunk still exists', async () => {
  const checked: unknown[] = [];
  let tries = 0;
  const load = keepLoading(async () => {
    tries += 1;
    if (tries < 3) throw lost();
    return 'layer';
  }, 0, async (error) => void checked.push(error));
  await load();
  assert.equal(checked.length, 2);
});

function page(status: number | null) {
  let last = 0;
  const seen = { asked: [] as string[], reloads: 0, now: 1_000_000_000, busy: false };
  const browser = {
    now: () => seen.now,
    status: async (url: string) => (seen.asked.push(url), status),
    busy: () => seen.busy,
    lastReload: () => last,
    reload: () => {
      last = seen.now;
      seen.reloads += 1;
    },
  };
  return { browser, seen };
}

const gone = (url: string) => Object.assign(new Error(`Failed to load chunk ${url} from module 12`), { name: 'ChunkLoadError' });

test('chunks removed by a newer deploy reload the page once, and again only for a later deploy', async () => {
  const { browser, seen } = page(404);
  await reloadWhenGone(gone('/_next/static/chunks/a1.js?dpl=x'), browser);
  assert.equal(seen.asked[0], '/_next/static/chunks/a1.js?dpl=x');
  seen.now += 30_000;
  await reloadWhenGone(gone('/_next/static/chunks/b2.js?dpl=x'), browser);
  await reloadWhenGone(gone('/_next/static/chunks/a1.js?dpl=x'), browser);
  assert.equal(seen.reloads, 1);
  seen.now += 3_600_000;
  await reloadWhenGone(gone('/_next/static/chunks/c3.js?dpl=y'), browser);
  assert.equal(seen.reloads, 2);
});

test('a chunk that still exists, or a server out of reach, never reloads the page', async () => {
  for (const status of [200, 503, null]) {
    const { browser, seen } = page(status);
    await reloadWhenGone(gone('/_next/static/chunks/a1.js'), browser);
    assert.equal(seen.reloads, 0);
  }
});

test('the reload waits while the person has something in hand', async () => {
  const { browser, seen } = page(404);
  seen.busy = true;
  await reloadWhenGone(gone('/_next/static/chunks/a1.js'), browser);
  assert.equal(seen.reloads, 0);
  seen.busy = false;
  await reloadWhenGone(gone('/_next/static/chunks/a1.js'), browser);
  assert.equal(seen.reloads, 1);
});
