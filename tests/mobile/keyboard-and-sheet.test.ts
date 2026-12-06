import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KEYBOARD_GAP, keyboardOverlap, revealOffset } from '../../apps/mobile/src/hooks/keyboard-core';
import {
  SHEET_DISMISS_DISTANCE,
  SHEET_DISMISS_VELOCITY,
  SHEET_UPWARD_RESISTANCE,
  contentDragsSheet,
  sheetDragOffset,
  shouldDismissSheet,
} from '../../apps/mobile/src/hooks/sheet-drag';

test('the keyboard covers only what lies below the bottom of the scroll view', () => {
  assert.equal(keyboardOverlap(0, 800, 720), 0);
  assert.equal(keyboardOverlap(300, 800, 720), 220);
  assert.equal(keyboardOverlap(60, 800, 720), 0);
  assert.equal(keyboardOverlap(300, 800, 800), 300);
});

test('a field already visible above the keyboard does not scroll', () => {
  assert.equal(revealOffset({ offset: 0, viewport: 700, overlap: 300, top: 100, bottom: 150 }), null);
});

test('a covered field scrolls until it sits one gap above the keyboard', () => {
  const next = revealOffset({ offset: 0, viewport: 700, overlap: 300, top: 500, bottom: 560 });
  assert.equal(next, 560 - 400 + KEYBOARD_GAP);
});

test('a form taller than the visible area keeps its top under the header instead of its bottom', () => {
  const next = revealOffset({ offset: 0, viewport: 700, overlap: 300, top: 300, bottom: 900 });
  assert.equal(next, 300 - KEYBOARD_GAP);
});

test('revealing never scrolls the content back up', () => {
  assert.equal(revealOffset({ offset: 400, viewport: 700, overlap: 300, top: 200, bottom: 900 }), null);
});

test('no reveal when the keyboard leaves no usable room or the target is empty', () => {
  assert.equal(revealOffset({ offset: 0, viewport: 300, overlap: 290, top: 500, bottom: 560 }), null);
  assert.equal(revealOffset({ offset: 0, viewport: 700, overlap: 300, top: 560, bottom: 560 }), null);
});

test('the reveal follows the keyboard frame by frame and lands on the final offset', () => {
  const frames = [0, 100, 200, 300].map(overlap => revealOffset({ offset: 0, viewport: 700, overlap, top: 500, bottom: 560 }));
  assert.deepEqual(frames, [null, null, 560 - 500 + KEYBOARD_GAP, 560 - 400 + KEYBOARD_GAP]);
});

test('dragging the sheet down follows the finger and dragging up resists', () => {
  assert.equal(sheetDragOffset(120), 120);
  assert.equal(sheetDragOffset(-100), -100 * SHEET_UPWARD_RESISTANCE);
});

test('the sheet closes past the distance or on a downward flick, and springs back otherwise', () => {
  assert.equal(shouldDismissSheet(SHEET_DISMISS_DISTANCE + 1, 0, 900), true);
  assert.equal(shouldDismissSheet(SHEET_DISMISS_DISTANCE, 0, 900), false);
  assert.equal(shouldDismissSheet(20, SHEET_DISMISS_VELOCITY, 900), true);
  assert.equal(shouldDismissSheet(-40, SHEET_DISMISS_VELOCITY, 900), false);
  assert.equal(shouldDismissSheet(SHEET_DISMISS_DISTANCE + 40, -SHEET_DISMISS_VELOCITY, 900), false);
});

test('a short sheet closes after a third of its height', () => {
  assert.equal(shouldDismissSheet(101, 0, 300), true);
  assert.equal(shouldDismissSheet(99, 0, 300), false);
});

test('the content drags the sheet only from its top and with the keyboard closed', () => {
  assert.equal(contentDragsSheet(0, 0), true);
  assert.equal(contentDragsSheet(-12, 0), true);
  assert.equal(contentDragsSheet(40, 0), false);
  assert.equal(contentDragsSheet(0, 280), false);
});
