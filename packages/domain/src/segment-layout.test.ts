import assert from 'node:assert/strict';
import { test } from 'node:test';
import { segmentLayout } from './segment-layout';

const total = (widths: readonly number[]) => Math.round(widths.reduce((sum, width) => sum + width, 0));

test('short labels keep equal segments', () => {
  const layout = segmentLayout([40, 50, 45, 40], 340, true);
  assert.equal(layout.fit, 'equal');
  assert.deepEqual(layout.widths, [85, 85, 85, 85]);
});

test('a label wider than an equal share takes the room the short ones leave', () => {
  const layout = segmentLayout([52, 68, 80, 64], 324, true);
  assert.equal(layout.fit, 'content');
  assert.equal(total(layout.widths), 324);
  assert.ok(layout.widths.every((width, i) => width - [52, 68, 80, 64][i] >= 8));
});

test('labels that cannot fit become icons when every segment has one', () => {
  const layout = segmentLayout([80, 100, 110, 90], 324, true);
  assert.equal(layout.fit, 'compact');
  assert.deepEqual(layout.widths, [81, 81, 81, 81]);
});

test('labels without icons shrink in proportion instead of being cut', () => {
  const layout = segmentLayout([200, 100], 270, false);
  assert.equal(layout.fit, 'shrink');
  assert.deepEqual(layout.widths, [180, 90]);
});

test('no options, no segments', () => {
  assert.deepEqual(segmentLayout([], 300, true).widths, []);
});
