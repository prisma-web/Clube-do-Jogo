import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { webBrowserSession } from '../../apps/web/src/lib/browser-session';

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

test('leaving marks the session opened last in any tab, and opening another one clears the mark', () => {
  webBrowserSession.open('session-1');
  assert.deepEqual([webBrowserSession.opened(), webBrowserSession.left()], ['session-1', null]);
  assert.equal(webBrowserSession.leave(), true);
  assert.equal(webBrowserSession.left(), 'session-1');
  webBrowserSession.open('session-2');
  assert.deepEqual([webBrowserSession.opened(), webBrowserSession.left()], ['session-2', null]);
  webBrowserSession.leave();
  webBrowserSession.ended();
  assert.deepEqual([webBrowserSession.opened(), webBrowserSession.left()], ['session-2', null]);
});

test('leaving is remembered also when no tab knows the session', () => {
  assert.equal(webBrowserSession.leave(), true);
  assert.equal(webBrowserSession.left(), '');
});

test('says when the browser refuses to remember it', () => {
  blocked = true;
  webBrowserSession.open('session-1');
  assert.equal(webBrowserSession.leave(), false);
  webBrowserSession.ended();
  assert.deepEqual([webBrowserSession.opened(), webBrowserSession.left()], [null, null]);
});

test('a sign-in waits for the sign-out another tab is finishing, and its own failure is not run twice', async () => {
  const other = Promise.withResolvers<void>();
  const holding = navigator.locks.request(KEY, () => other.promise);
  await soon();
  let runs = 0;
  const own = webBrowserSession.exclusive(async () => {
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
  assert.equal(await webBrowserSession.exclusive(async () => 'done'), 'done');
  assert.deepEqual(waited, [6_000]);
  frozen.resolve();
  await holding;
});
