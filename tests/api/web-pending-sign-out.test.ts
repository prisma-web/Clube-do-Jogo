import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { webPendingSignOut } from '../../apps/web/src/lib/pending-sign-out';

const KEY = 'clube-do-jogo:cf-sign-out-pending';
let blocked = false;
const stored = new Map<string, string>();
const reach = <T>(read: () => T) => {
  if (blocked) throw new Error('blocked');
  return read();
};
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: {
    localStorage: {
      getItem: (key: string) => reach(() => stored.get(key) ?? null),
      setItem: (key: string, value: string) => reach(() => stored.set(key, value)),
      removeItem: (key: string) => reach(() => stored.delete(key)),
    },
  },
});

afterEach(() => {
  blocked = false;
  stored.clear();
});

const soon = () => new Promise((resolve) => setTimeout(resolve, 5));

test('remembers the session to end until it is cleared, also when its id is not known', () => {
  assert.equal(webPendingSignOut.get(), null);
  for (const id of ['session-1', '']) {
    assert.equal(webPendingSignOut.set(id), true);
    assert.equal(webPendingSignOut.get(), id);
  }
  assert.equal(webPendingSignOut.set(null), true);
  assert.equal(webPendingSignOut.get(), null);
});

test('says when the browser refuses to remember it', () => {
  blocked = true;
  assert.equal(webPendingSignOut.set('session-1'), false);
  assert.equal(webPendingSignOut.get(), null);
});

test('a sign-in waits for the sign-out another tab is finishing, and its own failure is not run twice', async () => {
  const other = Promise.withResolvers<void>();
  const holding = navigator.locks.request(KEY, () => other.promise);
  await soon();
  let runs = 0;
  const own = webPendingSignOut.exclusive(async () => {
    runs += 1;
    throw new Error('refused');
  });
  await soon();
  assert.equal(runs, 0);
  other.resolve();
  await holding;
  await assert.rejects(own, { message: 'refused' });
  assert.equal(runs, 1);
});

test('a tab that never lets go does not stop the others', async (t) => {
  const waited: number[] = [];
  t.mock.method(AbortSignal, 'timeout', (limit: number) => {
    waited.push(limit);
    const abort = new AbortController();
    setTimeout(() => abort.abort(), 10);
    return abort.signal;
  });
  const frozen = Promise.withResolvers<void>();
  const holding = navigator.locks.request(KEY, () => frozen.promise);
  await soon();
  assert.equal(await webPendingSignOut.exclusive(async () => 'done'), 'done');
  assert.deepEqual(waited, [6_000]);
  frozen.resolve();
  await holding;
});
