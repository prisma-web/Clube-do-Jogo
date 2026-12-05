import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSheetScrollMemory } from '../../apps/mobile/src/lib/sheet-scroll-memory';

test('a view that mounts while the sheet is open starts at the top, even with the key of the view it replaced', () => {
  const memory = createSheetScrollMemory();
  memory.record('main', 500);
  assert.equal(memory.initial('main'), 0);
  memory.leave('main');
  memory.record('main', 120);
  assert.equal(memory.initial('main'), 0);
});

test('the views on screen when a game opened get their offsets back when the sheet returns', () => {
  const memory = createSheetScrollMemory();
  memory.record('main', 500);
  memory.record('tab:pending', 80);
  memory.hold();
  memory.leave('main');
  memory.leave('tab:pending');
  assert.equal(memory.initial('main'), 500);
  assert.equal(memory.initial('tab:pending'), 80);
  assert.equal(memory.initial('tab:voted'), 0);
  memory.settle();
  assert.equal(memory.initial('main'), 0);
});

test('a view that left before the game opened is not restored', () => {
  const memory = createSheetScrollMemory();
  memory.record('picker', 300);
  memory.leave('picker');
  memory.record('confirm', 40);
  memory.hold();
  assert.equal(memory.initial('picker'), 0);
  assert.equal(memory.initial('confirm'), 40);
});

test('closing the sheet forgets everything', () => {
  const memory = createSheetScrollMemory();
  memory.record('main', 500);
  memory.hold();
  memory.clear();
  assert.equal(memory.initial('main'), 0);
  memory.hold();
  assert.equal(memory.initial('main'), 0);
});
