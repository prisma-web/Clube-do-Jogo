import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IMAGE_ARRIVAL_MS, createImageArrivals } from '../../apps/mobile/src/lib/image-arrival';

test('a cover seen for the first time fades in, one already shown paints at once', () => {
  const arrivals = createImageArrivals();
  assert.equal(arrivals.transitionFor('https://img/a.jpg'), IMAGE_ARRIVAL_MS);
  arrivals.markShown('https://img/a.jpg');
  assert.equal(arrivals.transitionFor('https://img/a.jpg'), 0);
  assert.equal(arrivals.transitionFor('https://img/b.jpg'), IMAGE_ARRIVAL_MS);
});

test('no source means no transition', () => {
  const arrivals = createImageArrivals();
  assert.equal(arrivals.transitionFor(null), 0);
  assert.equal(arrivals.transitionFor(''), 0);
});

test('the memory of shown images is bounded and forgets the oldest first', () => {
  const arrivals = createImageArrivals(2);
  arrivals.markShown('a');
  arrivals.markShown('b');
  arrivals.markShown('c');
  assert.equal(arrivals.transitionFor('a'), IMAGE_ARRIVAL_MS);
  assert.equal(arrivals.transitionFor('b'), 0);
  assert.equal(arrivals.transitionFor('c'), 0);
});
