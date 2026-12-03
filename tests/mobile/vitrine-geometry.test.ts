import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BACKDROP_BASE_SCALE, backdropPanelOutline, framingAfterPan, type BackdropBand } from '@clube-do-jogo/domain';
import {
  coverTransform,
  movePositions,
  orderFromPositions,
  reorderSlot,
  steppedValue,
  vitrinePanels,
  type VitrineEdge,
} from '../../apps/mobile/src/features/profile/vitrine-geometry';

const close = (actual: number, expected: number, message?: string) => assert.ok(Math.abs(actual - expected) < 1e-6, message ?? `${actual} ≈ ${expected}`);

const edgeXAt = (line: VitrineEdge, y: number, height: number) => line.x + line.topOffset * (1 - (2 * y) / height);

test('panels split the band with the same slanted cuts as the domain outline', () => {
  const band: BackdropBand = { width: 300, height: 160, cut: 40, leans: [1, -0.5] };
  const panels = vitrinePanels(band);
  assert.equal(panels.length, 3);
  assert.equal(panels[0].left, null);
  assert.equal(panels[2].right, null);
  assert.equal(panels[1].boxLeft, 100 - 80);
  assert.equal(panels[1].boxWidth, 100 + 160);
  const outline = backdropPanelOutline(band, 1);
  const cut = panels[1].left!;
  close(edgeXAt(cut, 0, 160), outline[0].x, 'top of the cut sits on the outline');
  close(edgeXAt(cut, 160, 160), outline[3].x, 'bottom of the cut sits on the outline');
  close(edgeXAt(cut, 0, 160), 140, 'top of the first cut leans right by lean x cut');
  close(Math.tan((cut.skewDeg * Math.PI) / 180) * -80, 40, 'the skew reproduces the top offset from the centre');
  assert.equal(panels[0].right!.x, 101, 'the right edge overlaps by one pixel');
});

test('cover framing matches CSS object-position with scale around the focus', () => {
  const box = { width: 200, height: 100, slot: 120 };
  const image = { width: 300, height: 400 };
  const centred = coverTransform(box, image, { x: 0.5, y: 0.5, zoom: 1 });
  assert.equal(centred.width, 200);
  close(centred.height, 266.666666);
  assert.equal(centred.scale, BACKDROP_BASE_SCALE);
  close(centred.translateX, 0);
  close(centred.translateY, (100 - 266.666666) / 2);
  const top = coverTransform(box, image, { x: 0.5, y: 0, zoom: 1 });
  close(top.translateY - (top.height * top.scale - top.height) / 2, 0, 'y = 0 pins the top edge');
  const bottom = coverTransform(box, image, { x: 0.5, y: 1, zoom: 2 });
  close(bottom.translateY + (bottom.height * bottom.scale + bottom.height) / 2, 100, 'y = 1 pins the bottom edge');
});

test('the domain pan moves the rendered picture 1:1 with the finger and stops at its edges', () => {
  const box = { width: 200, height: 100, slot: 120 };
  const image = { width: 300, height: 400 };
  const start = { x: 0.5, y: 0.5, zoom: 1 };
  const moved = framingAfterPan(start, { x: 0, y: 30 }, box, image);
  const before = coverTransform(box, image, start);
  const after = coverTransform(box, image, moved);
  close(after.translateY - before.translateY, 30, 'the picture follows the finger exactly');
  assert.equal(framingAfterPan(start, { x: 0, y: 1000 }, box, image).y, 0);
  assert.equal(framingAfterPan(start, { x: 0, y: -1000 }, box, image).y, 1);
  const zoomed = framingAfterPan({ x: 0.5, y: 0.5, zoom: 2 }, { x: -25, y: 0 }, box, image);
  close(coverTransform(box, image, zoomed).translateX - coverTransform(box, image, { x: 0.5, y: 0.5, zoom: 2 }).translateX, -25, 'also when zoomed');
});

test('zoomed out, the whole cover is drawn inside the panel and never smaller', () => {
  const box = { width: 200, height: 100, slot: 120 };
  const image = { width: 300, height: 400 };
  const whole = coverTransform(box, image, { x: 0.5, y: 0.5, zoom: 0.1 });
  close(whole.height * whole.scale, 100, 'the full height fits');
  close(whole.width * whole.scale, 75, 'the full width fits');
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
});

test('intensity slider snaps to steps of 5 between 0 and 100', () => {
  assert.equal(steppedValue(0, 200), 0);
  assert.equal(steppedValue(200, 200), 100);
  assert.equal(steppedValue(101, 200), 50);
  assert.equal(steppedValue(-20, 200), 0);
  assert.equal(steppedValue(260, 200), 100);
  assert.equal(steppedValue(50, 0), 0);
});
