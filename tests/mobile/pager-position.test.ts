import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageAt, thumbBox } from '../../apps/mobile/src/ui/pager-position';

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

const EQUAL = [80, 80, 80, 80];

test('the thumb follows the pager offset, one segment per page', () => {
  assert.deepEqual(thumbBox(0, EQUAL), { x: 0, width: 80 });
  assert.deepEqual(thumbBox(0.25, EQUAL), { x: 20, width: 80 });
  assert.deepEqual(thumbBox(2.5, EQUAL), { x: 200, width: 80 });
  assert.deepEqual(thumbBox(3, EQUAL), { x: 240, width: 80 });
});

test('the thumb grows and shrinks between segments of different widths', () => {
  const widths = [60, 100, 80];
  assert.deepEqual(thumbBox(0.5, widths), { x: 30, width: 80 });
  assert.deepEqual(thumbBox(1, widths), { x: 60, width: 100 });
  assert.deepEqual(thumbBox(1.5, widths), { x: 110, width: 90 });
});

test('the thumb stops at the first and last segment', () => {
  assert.deepEqual(thumbBox(-0.3, EQUAL), { x: 0, width: 80 });
  assert.deepEqual(thumbBox(3.4, EQUAL), { x: 240, width: 80 });
});

test('no tabs means no movement', () => {
  assert.equal(pageAt(1.7, 0), 0);
  assert.deepEqual(thumbBox(1.7, []), { x: 0, width: 0 });
});
