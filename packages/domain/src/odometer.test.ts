import assert from 'node:assert/strict';
import test from 'node:test';
import { digitStrip, rollDirection, rollSlots, rollState } from './odometer';

test('o dígito passa pelos vizinhos no sentido da mudança', () => {
  assert.deepEqual(digitStrip('7', '2', 'up'), ['7', '8', '9', '0', '1', '2']);
  assert.deepEqual(digitStrip('2', '9', 'down'), ['2', '1', '0', '9']);
  assert.deepEqual(digitStrip('4', '4', 'up'), ['4']);
  assert.deepEqual(digitStrip('', '1', 'up'), ['', '1']);
});

test('as casas são alinhadas pela direita e o que não é número fica parado', () => {
  assert.deepEqual(rollSlots('9', '10', 'up').map((s) => s.strip), [['', '1'], ['9', '0']]);
  assert.deepEqual(rollSlots('1.5', '2.5', 'up').map((s) => s.strip), [['1', '2'], ['.'], ['5']]);
  assert.deepEqual(rollSlots('10', '9', 'down').map((s) => s.strip), [['0', '9']]);
  assert.deepEqual(rollSlots('9', '10', 'up').map((s) => s.key), [1, 0]);
});

test('só rola quando o valor do mesmo item muda', () => {
  const start = { id: 'a', value: 3, from: null, run: 0 };
  assert.equal(rollState(start, 'a', 3), start);
  assert.deepEqual(rollState(start, 'a', 4), { id: 'a', value: 4, from: 3, run: 1 });
  assert.deepEqual(rollState(start, 'b', 9), { id: 'b', value: 9, from: null, run: 1 });
  assert.equal(rollDirection(4, 3), 'down');
  assert.equal(rollDirection(3, 4), 'up');
});
