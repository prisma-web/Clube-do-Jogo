import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { webRenewalCodes } from '../../apps/web/src/lib/renewal-codes';

const KEY = 'clube-do-jogo:cf-renewal-code';
let blocked = false;
const stored = new Map<string, string>();
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: {
    localStorage: {
      getItem: (key: string) => {
        if (blocked) throw new Error('blocked');
        return stored.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        if (blocked) throw new Error('blocked');
        stored.set(key, value);
      },
    },
  },
});

afterEach(() => {
  blocked = false;
  stored.clear();
});

test('a tab waits for the change another tab is making', async () => {
  let finish: () => void = () => undefined;
  const other = navigator.locks.request(KEY, () => new Promise<void>((resolve) => (finish = resolve)));
  await new Promise((resolve) => setTimeout(resolve, 5));
  const change = webRenewalCodes.update((known) => known || 'own');
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(stored.has(KEY), false);
  stored.set(KEY, 'of the other tab');
  finish();
  await Promise.all([other, change]);
  assert.equal(stored.get(KEY), 'of the other tab');
});

test('blocked storage has no saved code, refuses to save one and does not lock the next change', async () => {
  blocked = true;
  const seen: Array<string | null> = [];
  await assert.rejects(webRenewalCodes.update((known) => (seen.push(known), 'code')), { message: 'blocked' });
  assert.deepEqual(seen, [null]);
  blocked = false;
  await webRenewalCodes.update(() => 'code');
  assert.equal(stored.get(KEY), 'code');
});

test('a code has the shape the Worker accepts', () => {
  assert.match(webRenewalCodes.create(), /^[A-Za-z0-9_-]{16,128}$/);
});
