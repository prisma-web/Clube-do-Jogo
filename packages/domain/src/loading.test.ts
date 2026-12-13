import assert from 'node:assert/strict';
import test from 'node:test';
import { BUSY_HINT_DELAY_MS, BUSY_HINT_MIN_MS, loaderStep, revealPhase } from './loading';

test('missing data shows the skeleton at once: the rule takes no time input, so nothing can delay the first frame', () => {
  assert.equal(revealPhase.length, 1);
  assert.equal(revealPhase({ hasData: false, failed: false }), 'skeleton');
});

test('cached data paints as content at once, also while it revalidates or after a failed refetch', () => {
  assert.equal(revealPhase({ hasData: true, failed: false }), 'content');
  assert.equal(revealPhase({ hasData: true, failed: true }), 'content');
});

test('a failed first load shows the error, never an endless skeleton', () => {
  assert.equal(revealPhase({ hasData: false, failed: true }), 'error');
});

test('a busy hint inside a control that keeps its content waits before showing, so a fast answer never flickers', () => {
  assert.deepEqual(loaderStep({ loading: true, shown: false, shownAt: 0, now: 0 }), { after: BUSY_HINT_DELAY_MS, shown: true });
});

test('a busy hint stays its minimum time once shown', () => {
  assert.deepEqual(loaderStep({ loading: false, shown: true, shownAt: 1000, now: 1200 }), { after: BUSY_HINT_MIN_MS - 200, shown: false });
  assert.deepEqual(loaderStep({ loading: false, shown: true, shownAt: 1000, now: 1000 + BUSY_HINT_MIN_MS + 50 }), { after: 0, shown: false });
});

test('a busy hint does nothing when its state already matches', () => {
  assert.equal(loaderStep({ loading: true, shown: true, shownAt: 0, now: 10 }), null);
  assert.equal(loaderStep({ loading: false, shown: false, shownAt: 0, now: 10 }), null);
});
