import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CatalogPendingGame } from '@clube-do-jogo/data';
import { CATALOG_REQUEST_POLL_MS } from '@clube-do-jogo/domain';
import { followCatalogRequest } from '../src/catalog-requests';

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function follower(states: CatalogPendingGame['state'][], visible = () => true) {
  const asked: string[] = [];
  const seen: CatalogPendingGame['state'][] = [];
  const stop = followCatalogRequest('pending-1', {
    status: async (id) => {
      asked.push(id);
      return { id, title: 'Hollow Knight', state: states[Math.min(asked.length - 1, states.length - 1)] };
    },
    visible,
    onUpdate: (result) => void seen.push(result.state),
  });
  return { asked, seen, stop };
}

test('following a request polls at once and on every interval', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { asked, seen, stop } = follower(['queued', 'researching']);
  await flush();
  t.mock.timers.tick(CATALOG_REQUEST_POLL_MS);
  await flush();
  assert.deepEqual(asked, ['pending-1', 'pending-1']);
  assert.deepEqual(seen, ['queued', 'researching']);
  stop();
});

test('stopping (unmount or a new search) ends the polling and drops a late answer', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { asked, seen, stop } = follower(['queued']);
  stop();
  await flush();
  t.mock.timers.tick(CATALOG_REQUEST_POLL_MS * 3);
  await flush();
  assert.deepEqual(asked, ['pending-1']);
  assert.deepEqual(seen, []);
});

test('a published game stops the polling by itself', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { asked, seen } = follower(['published']);
  await flush();
  t.mock.timers.tick(CATALOG_REQUEST_POLL_MS * 3);
  await flush();
  assert.deepEqual(asked, ['pending-1']);
  assert.deepEqual(seen, ['published']);
});

test('a hidden screen skips the request until it is visible again', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let shown = false;
  const { asked, stop } = follower(['queued'], () => shown);
  await flush();
  assert.deepEqual(asked, []);
  shown = true;
  t.mock.timers.tick(CATALOG_REQUEST_POLL_MS);
  await flush();
  assert.deepEqual(asked, ['pending-1']);
  stop();
});
