import assert from 'node:assert/strict';
import test from 'node:test';
import { PULL_MARK, pullDotLight, pullDotsLit, pullProgress } from './pull-mark';

test('o puxão só conta depois da folga do toque e satura no disparo', () => {
  assert.equal(pullProgress(-40), 0);
  assert.equal(pullProgress(PULL_MARK.slop), 0);
  assert.equal(pullProgress(PULL_MARK.slop + PULL_MARK.distance / 2), 0.5);
  assert.equal(pullProgress(1000), 1);
});

test('os quatro botões acendem um a um', () => {
  assert.deepEqual([0, 0.24, 0.25, 0.5, 0.75, 1].map((p) => pullDotsLit(p)), [0, 0, 1, 2, 3, 4]);
  assert.deepEqual([0, 1, 2, 3].map((i) => pullDotLight(0.375, i)), [1, 0.5, 0, 0]);
  assert.deepEqual([0, 1, 2, 3].map((i) => pullDotLight(1, i)), [1, 1, 1, 1]);
});
