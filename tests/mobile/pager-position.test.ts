import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageAt, thumbOffset } from '../../apps/mobile/src/ui/pager-position';

test('the selected segment flips when the pager passes the halfway point', () => {
  assert.equal(pageAt(0, 3), 0);
  assert.equal(pageAt(0.49, 3), 0);
  assert.equal(pageAt(0.5, 3), 1);
  assert.equal(pageAt(1.2, 3), 1);
  assert.equal(pageAt(1.51, 3), 2);
});

test('the selected segment stays inside the tabs when the pager overscrolls', () => {
  assert.equal(pageAt(-0.4, 3), 0);
  assert.equal(pageAt(-3, 3), 0);
  assert.equal(pageAt(2.8, 3), 2);
  assert.equal(pageAt(7, 3), 2);
});

test('the thumb follows the pager offset, one segment per page', () => {
  assert.equal(thumbOffset(0, 4, 80), 0);
  assert.equal(thumbOffset(0.25, 4, 80), 20);
  assert.equal(thumbOffset(2.5, 4, 80), 200);
  assert.equal(thumbOffset(3, 4, 80), 240);
});

test('the thumb stops at the first and last segment', () => {
  assert.equal(thumbOffset(-0.3, 4, 80), 0);
  assert.equal(thumbOffset(3.4, 4, 80), 240);
});

test('no tabs means no movement', () => {
  assert.equal(pageAt(1.7, 0), 0);
  assert.equal(thumbOffset(1.7, 0, 80), 0);
});
