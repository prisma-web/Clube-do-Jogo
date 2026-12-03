import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_FRAMING, FRAMING_ZOOM_MAX } from '@clube-do-jogo/domain';
import {
  VITRINE_BASE_SCALE,
  coverTransform,
  edgeXAt,
  framingAfterPan,
  framingAfterPinch,
  moveInList,
  movePositions,
  orderFromPositions,
  reorderSlot,
  steppedValue,
  vitrinePanelAt,
  vitrinePanels,
} from '../../apps/mobile/src/features/profile/vitrine-geometry';

const close = (actual: number, expected: number, message?: string) => assert.ok(Math.abs(actual - expected) < 1e-6, message ?? `${actual} ≈ ${expected}`);

test('panels split the band with slanted cuts like the web backdrop', () => {
  const panels = vitrinePanels([1, -0.5], 300, 160, 40);
  assert.equal(panels.length, 3);
  assert.equal(panels[0].left, null);
  assert.equal(panels[2].right, null);
  assert.equal(panels[1].boxLeft, 100 - 80);
  assert.equal(panels[1].boxWidth, 100 + 160);
  const cut = panels[1].left!;
  close(edgeXAt(cut, 0, 160), 140, 'top of the first cut leans right by lean x cut');
  close(edgeXAt(cut, 160, 160), 60, 'bottom leans left by the same amount');
  close(edgeXAt(cut, 80, 160), 100, 'the middle stays on the panel boundary');
  close(Math.tan((cut.skewDeg * Math.PI) / 180) * -80, 40, 'the skew reproduces the top offset from the centre');
  assert.equal(panels[0].right!.x, 101, 'the right edge overlaps by one pixel');
});

test('a touch selects the panel under the finger along the slanted cut', () => {
  const panels = vitrinePanels([1], 200, 100, 40);
  assert.equal(vitrinePanelAt(110, 0, panels, 100), 0, 'top: the cut is at 140');
  assert.equal(vitrinePanelAt(110, 100, panels, 100), 1, 'bottom: the cut is at 60');
  assert.equal(vitrinePanelAt(5, 50, panels, 100), 0);
  assert.equal(vitrinePanelAt(195, 50, panels, 100), 1);
  assert.equal(vitrinePanelAt(50, 50, vitrinePanels([], 200, 100), 100), 0);
});

test('cover framing matches CSS object-position with scale around the focus', () => {
  const box = { width: 200, height: 100 };
  const image = { width: 300, height: 400 };
  const centred = coverTransform(box, image, { x: 0.5, y: 0.5, zoom: 1 });
  assert.equal(centred.width, 200);
  close(centred.height, 266.666666);
  assert.equal(centred.scale, VITRINE_BASE_SCALE);
  close(centred.translateX, 0);
  close(centred.translateY, (100 - 266.666666) / 2);
  const top = coverTransform(box, image, { x: 0.5, y: 0, zoom: 1 });
  close(top.translateY - (top.height * top.scale - top.height) / 2, 0, 'y = 0 pins the top edge');
  const bottom = coverTransform(box, image, { x: 0.5, y: 1, zoom: 2 });
  close(bottom.translateY + (bottom.height * bottom.scale + bottom.height) / 2, 100, 'y = 1 pins the bottom edge');
});

test('dragging moves the picture 1:1 with the finger and stops at its edges', () => {
  const box = { width: 200, height: 100 };
  const image = { width: 300, height: 400 };
  const start = { x: 0.5, y: 0.5, zoom: 1 };
  const moved = framingAfterPan(start, 0, 30, box, image);
  const before = coverTransform(box, image, start);
  const after = coverTransform(box, image, moved);
  close(after.translateY - before.translateY, 30, 'the picture follows the finger exactly');
  assert.equal(framingAfterPan(start, 0, 1000, box, image).y, 0);
  assert.equal(framingAfterPan(start, 0, -1000, box, image).y, 1);
  const zoomed = framingAfterPan({ x: 0.5, y: 0.5, zoom: 2 }, -25, 0, box, image);
  close(coverTransform(box, image, zoomed).translateX - coverTransform(box, image, { x: 0.5, y: 0.5, zoom: 2 }).translateX, -25, 'also when zoomed');
});

test('pinch zoom is clamped and keeps the position', () => {
  assert.deepEqual(framingAfterPinch(DEFAULT_FRAMING, 1.5), { ...DEFAULT_FRAMING, zoom: 1.5 });
  assert.equal(framingAfterPinch(DEFAULT_FRAMING, 9).zoom, FRAMING_ZOOM_MAX);
  assert.equal(framingAfterPinch(DEFAULT_FRAMING, 0.2).zoom, 1);
});

test('reorder: the slot under the finger, others shift around the lifted row', () => {
  assert.equal(reorderSlot(0, 40, 60, 5), 1);
  assert.equal(reorderSlot(0, 20, 60, 5), 0);
  assert.equal(reorderSlot(3, -500, 60, 5), 0);
  assert.equal(reorderSlot(3, 500, 60, 5), 4);
  const positions = { a: 0, b: 1, c: 2, d: 3 };
  assert.deepEqual(orderFromPositions(movePositions(positions, 'a', 2)), ['b', 'c', 'a', 'd']);
  assert.deepEqual(orderFromPositions(movePositions(positions, 'd', 0)), ['d', 'a', 'b', 'c']);
  assert.deepEqual(movePositions(positions, 'b', 1), positions);
  assert.deepEqual(moveInList(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c']);
  assert.deepEqual(moveInList(['a', 'b', 'c'], 2, 3), ['a', 'b', 'c'], 'out of range keeps the order');
});

test('intensity slider snaps to steps of 5 between 0 and 100', () => {
  assert.equal(steppedValue(0, 200), 0);
  assert.equal(steppedValue(200, 200), 100);
  assert.equal(steppedValue(101, 200), 50);
  assert.equal(steppedValue(-20, 200), 0);
  assert.equal(steppedValue(260, 200), 100);
  assert.equal(steppedValue(50, 0), 0);
});
