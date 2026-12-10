import assert from 'node:assert/strict';
import test from 'node:test';
import { LOADER_DELAY_MS, LOADER_MIN_MS, loaderStep } from './loading';

test('a loader waits the delay before showing', () => {
  assert.deepEqual(loaderStep({ loading: true, shown: false, shownAt: 0, now: 0 }), { after: LOADER_DELAY_MS, shown: true });
});

test('a shown loader stays for the minimum time', () => {
  assert.deepEqual(loaderStep({ loading: false, shown: true, shownAt: 1000, now: 1200 }), { after: LOADER_MIN_MS - 200, shown: false });
});

test('a loader that already stayed long enough hides at once', () => {
  assert.deepEqual(loaderStep({ loading: false, shown: true, shownAt: 1000, now: 1000 + LOADER_MIN_MS + 50 }), { after: 0, shown: false });
});

test('nothing changes while state and visibility agree', () => {
  assert.equal(loaderStep({ loading: true, shown: true, shownAt: 0, now: 10 }), null);
  assert.equal(loaderStep({ loading: false, shown: false, shownAt: 0, now: 10 }), null);
});

test('custom timings are honoured', () => {
  assert.deepEqual(loaderStep({ loading: true, shown: false, shownAt: 0, now: 0, delay: 150 }), { after: 150, shown: true });
  assert.deepEqual(loaderStep({ loading: false, shown: true, shownAt: 0, now: 100, minVisible: 300 }), { after: 200, shown: false });
});
