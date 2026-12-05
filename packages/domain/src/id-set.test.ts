import assert from 'node:assert/strict';
import test from 'node:test';
import { idSetFromParam, idSetParam, toggleId } from './id-set';

test('a set of ids survives a round trip through the address', () => {
  assert.equal(idSetParam(new Set()), null);
  const param = idSetParam(new Set(['u2', 'u1']));
  assert.equal(param, 'u1,u2');
  assert.deepEqual([...idSetFromParam(param)], ['u1', 'u2']);
  assert.equal(idSetFromParam(null).size, 0);
  assert.equal(idSetFromParam('').size, 0);
  assert.deepEqual([...idSetFromParam('u1,,u3,')], ['u1', 'u3']);
});

test('toggling an id adds it once and removes it on the second toggle', () => {
  const start = new Set(['a']);
  assert.deepEqual([...toggleId(start, 'b')].sort(), ['a', 'b']);
  assert.deepEqual([...toggleId(start, 'a')], []);
  assert.deepEqual([...start], ['a']);
});
