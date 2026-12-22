import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eachAtOnce } from '../../apps/web/src/lib/at-once';

const items = Array.from({ length: 30 }, (_, n) => n);
const turn = () => new Promise((resolve) => setTimeout(resolve, 2));

test('every item is worked once, never more than the limit at a time', async () => {
  const done: number[] = [];
  let open = 0;
  let mostOpen = 0;
  await eachAtOnce(items, 8, async (item) => {
    mostOpen = Math.max(mostOpen, ++open);
    await turn();
    open -= 1;
    done.push(item);
    return 'next';
  });
  assert.deepEqual(done.sort((a, b) => a - b), items);
  assert.equal(mostOpen, 8);
});

test('after a stop no other item starts', async () => {
  const started: number[] = [];
  await eachAtOnce(items, 8, async (item) => {
    started.push(item);
    if (item !== 2) await turn();
    return item === 2 ? 'stop' : 'next';
  });
  assert.deepEqual(started, items.slice(0, 8));
});

test('a failure reaches the caller only after the work already started has finished, and starts nothing else', async () => {
  const started: number[] = [];
  const finished: number[] = [];
  const failure = new Error('down');
  await assert.rejects(
    eachAtOnce(items, 8, async (item) => {
      started.push(item);
      if (item === 2) throw failure;
      await turn();
      finished.push(item);
      return 'next';
    }),
    failure,
  );
  assert.deepEqual(finished, [0, 1, 3, 4, 5, 6, 7]);
  await turn();
  await turn();
  assert.equal(started.length, 8);
});
