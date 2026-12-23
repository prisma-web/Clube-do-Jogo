import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearAccountCache, readAccountCache, writeAccountCache } from '../../apps/web/src/lib/account-cache';

const items = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    get length() {
      return items.size;
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  },
});
const DAY = 24 * 60 * 60_000;

test('a saved value comes back with its account for three days', () => {
  writeAccountCache('clube:a', 'ana', ['x'], 0);
  assert.deepEqual(readAccountCache('clube:a', 3 * DAY), { accountId: 'ana', value: ['x'] });
  assert.equal(readAccountCache('clube:a', 3 * DAY + 1), null);
});

test('values of another shape are ignored', () => {
  for (const value of ['null', '{', '[]', '{"accountId":"ana","clubs":[]}', '{"accountId":"ana","value":[]}']) {
    items.set('clube:b', value);
    assert.equal(readAccountCache('clube:b'), null, value);
  }
});

test('clearing a prefix keeps every other key', () => {
  items.clear();
  for (const key of ['clube:1', 'clube:2', 'tema']) items.set(key, '1');
  clearAccountCache('clube:');
  assert.deepEqual([...items.keys()], ['tema']);
});
