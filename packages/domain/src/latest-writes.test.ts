import assert from 'node:assert/strict';
import test from 'node:test';
import { createLatestWrites } from './latest-writes';

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function harness(initial: string) {
  let shown = initial;
  const sent: string[] = [];
  const errors: unknown[] = [];
  let rollbacks = 0;
  const gates: ReturnType<typeof deferred>[] = [];
  const writes = createLatestWrites();
  const put = (value: string) => {
    const gate = deferred();
    gates.push(gate);
    return writes.write('slot', {
      value,
      current: () => shown,
      show: (next) => {
        shown = next;
      },
      send: () => {
        sent.push(value);
        return gate.promise;
      },
      onRolledBack: () => {
        rollbacks += 1;
      },
      onError: (error) => errors.push(error),
    });
  };
  return { put, gates, sent, errors, writes, shown: () => shown, rollbacks: () => rollbacks };
}

test('the latest value wins and superseded writes are skipped', async () => {
  const h = harness('none');
  const a = h.put('A');
  await new Promise((done) => setImmediate(done));
  const b = h.put('B');
  const a2 = h.put('A');
  assert.equal(h.shown(), 'A');
  h.gates[0].resolve();
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(h.sent, ['A', 'A']);
  h.gates[2].resolve();
  assert.deepEqual(await Promise.all([a, b, a2]), [true, true, true]);
  assert.deepEqual(h.sent, ['A', 'A']);
  assert.equal(h.shown(), 'A');
  assert.equal(h.writes.pending('slot'), false);
});

test('a failure after a newer value leaves the newer value alone', async () => {
  const h = harness('none');
  const a = h.put('A');
  await new Promise((done) => setImmediate(done));
  const b = h.put('B');
  h.gates[0].reject(new Error('refused'));
  h.gates[1].resolve();
  assert.deepEqual(await Promise.all([a, b]), [false, true]);
  assert.equal(h.shown(), 'B');
  assert.equal(h.rollbacks(), 0);
  assert.equal(h.errors.length, 1);
});

test('a failure of the latest value returns to the last saved one', async () => {
  const h = harness('none');
  const a = h.put('A');
  h.gates[0].resolve();
  await a;
  const b = h.put('B');
  h.gates[1].reject(new Error('refused'));
  assert.equal(await b, false);
  assert.equal(h.shown(), 'A');
  assert.equal(h.rollbacks(), 1);
});

test('a failure after an earlier success in the same burst returns to that success', async () => {
  const h = harness('none');
  const a = h.put('A');
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(h.sent, ['A']);
  const b = h.put('B');
  h.gates[0].resolve();
  await a;
  h.gates[1].reject(new Error('refused'));
  assert.equal(await b, false);
  assert.equal(h.shown(), 'A');
});

test('taps made before the first write starts send only the last one', async () => {
  const h = harness('none');
  const writes = [h.put('A'), h.put('B'), h.put('C')];
  h.gates[2].resolve();
  assert.deepEqual(await Promise.all(writes), [true, true, true]);
  assert.deepEqual(h.sent, ['C']);
});

test('a result carrying an error counts as a failure', async () => {
  const writes = createLatestWrites();
  let shown = 'none';
  const errors: unknown[] = [];
  const saved = await writes.write('slot', {
    value: 'A',
    current: () => shown,
    show: (next) => {
      shown = next;
    },
    send: async () => ({ error: 'denied' }),
    onError: (error) => errors.push(error),
  });
  assert.equal(saved, false);
  assert.equal(shown, 'none');
  assert.deepEqual(errors, ['denied']);
});
