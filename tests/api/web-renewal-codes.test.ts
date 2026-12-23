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
      setItem: (key: string, value: string) => void stored.set(key, value),
    },
  },
});

afterEach(() => {
  blocked = false;
  stored.clear();
});

test('two tabs that renew together keep one code', async () => {
  const code = (own: string) => webRenewalCodes.update((known) => known ?? own);
  await Promise.all([code('first'), code('second')]);
  assert.equal(stored.get(KEY), 'first');
});

test('blocked storage refuses the change and does not lock the next one', async () => {
  blocked = true;
  await assert.rejects(webRenewalCodes.update(() => 'code'), { message: 'blocked' });
  blocked = false;
  await webRenewalCodes.update(() => 'code');
  assert.equal(stored.get(KEY), 'code');
});

test('a code has the shape the Worker accepts', () => {
  assert.match(webRenewalCodes.create(), /^[A-Za-z0-9_-]{16,128}$/);
});
