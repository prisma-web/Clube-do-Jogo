import assert from 'node:assert/strict';
import test from 'node:test';
import { createLatestSave, type LatestSaveOutcome } from './latest-save';

function gate() {
  let open!: () => void;
  let shut!: (error: unknown) => void;
  const promise = new Promise<void>((resolve, reject) => {
    open = resolve;
    shut = reject;
  });
  return { promise, open, shut };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('one save per key is in flight; a burst sends the first and the latest, in order', async () => {
  const save = createLatestSave();
  const sent: string[] = [];
  const gates = new Map<string, ReturnType<typeof gate>>();
  const order = (name: string) => () => {
    sent.push(name);
    const g = gate();
    gates.set(name, g);
    return g.promise;
  };
  const first = save('list-1', order('a'));
  const second = save('list-1', order('b'));
  const third = save('list-1', order('c'));
  await tick();
  assert.deepEqual(sent, ['a'], 'nothing else goes out while the first is in flight');
  gates.get('a')!.open();
  assert.deepEqual(await first, { status: 'saved' });
  assert.deepEqual(await second, { status: 'superseded' }, 'an order replaced before it went out is never sent');
  await tick();
  assert.deepEqual(sent, ['a', 'c']);
  gates.get('c')!.open();
  assert.deepEqual(await third, { status: 'saved' });
});

test('separate keys do not wait for each other', async () => {
  const save = createLatestSave();
  const sent: string[] = [];
  const held = gate();
  void save('list-1', () => (sent.push('one'), held.promise));
  void save('list-2', () => (sent.push('two'), Promise.resolve()));
  await tick();
  assert.deepEqual(sent, ['one', 'two']);
  held.open();
});

test('a failure followed by a newer order is superseded, and only a failure of the latest is reported', async () => {
  const save = createLatestSave();
  const failing = gate();
  const outcomes: LatestSaveOutcome[] = [];
  const first = save('list-1', () => failing.promise).then((outcome) => (outcomes.push(outcome), outcome));
  const second = save('list-1', () => Promise.reject(new Error('rede'))).then((outcome) => (outcomes.push(outcome), outcome));
  await tick();
  failing.shut(new Error('primeira'));
  assert.deepEqual(await first, { status: 'superseded' }, 'the first move must not roll back over the second');
  const last = await second;
  assert.equal(last.status, 'failed');
  assert.equal(last.status === 'failed' && last.error instanceof Error ? last.error.message : null, 'rede');
  assert.deepEqual(outcomes.map((outcome) => outcome.status), ['superseded', 'failed']);
});

test('after a lane drains, the next save starts at once', async () => {
  const save = createLatestSave();
  assert.deepEqual(await save('list-1', () => Promise.resolve()), { status: 'saved' });
  let sent = false;
  assert.deepEqual(await save('list-1', async () => { sent = true; }), { status: 'saved' });
  assert.equal(sent, true);
});
