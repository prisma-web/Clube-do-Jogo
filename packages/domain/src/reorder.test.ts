import assert from 'node:assert/strict';
import test from 'node:test';
import { moveItem } from './reorder';

test('moveItem takes an item out and puts it at the new index', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveItem(['a', 'b'], 1, 1), ['a', 'b']);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 99), ['b', 'c', 'a']);
  assert.deepEqual(moveItem(['a', 'b'], 5, 0), ['a', 'b']);
});

test('moveItem never changes the list it was given', () => {
  const list = Object.freeze(['a', 'b', 'c']);
  moveItem(list, 0, 2);
  assert.deepEqual(list, ['a', 'b', 'c']);
});
