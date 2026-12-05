import assert from 'node:assert/strict';
import { test } from 'node:test';
import { batchById } from '../../apps/mobile/src/state/batch-by-id';

test('ids asked in the same tick are read in one call, each caller gets its own value', async () => {
  const calls: string[][] = [];
  const read = batchById<readonly string[]>(async ids => {
    calls.push(ids);
    return new Map([['a', ['https://cdn/a.jpg']]]);
  }, []);
  const [a, b, again] = await Promise.all([read('a'), read('b'), read('a')]);
  assert.deepEqual(calls, [['a', 'b']]);
  assert.deepEqual(a, ['https://cdn/a.jpg']);
  assert.deepEqual(again, ['https://cdn/a.jpg']);
  assert.deepEqual(b, [], 'an id the server did not return gets the missing value');
  await read('c');
  assert.deepEqual(calls, [['a', 'b'], ['c']], 'a later tick starts a new batch');
});

test('a failed read rejects every caller of that batch only', async () => {
  let fail = true;
  const read = batchById<number>(async ids => {
    if (fail) throw new Error('offline');
    return new Map(ids.map(id => [id, id.length]));
  }, 0);
  const results = await Promise.allSettled([read('a'), read('bb')]);
  assert.deepEqual(results.map(result => result.status), ['rejected', 'rejected']);
  fail = false;
  assert.equal(await read('bb'), 2);
});
