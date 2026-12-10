import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HOLD_WHEEL,
  holdWheelAim,
  holdWheelAngle,
  holdWheelGeometry,
  holdWheelHub,
  holdWheelIndexAt,
  holdWheelNearestWedge,
  holdWheelWedgeAt,
  holdWheelWedgePath,
} from './hold-wheel';

const phone = { width: 390, height: 844 };
const desktop = { width: 1280, height: 800 };

const mid = (g: { R0: number; R1: number }) => (g.R0 + g.R1) / 2;

test('pins the wheel constants', () => {
  assert.deepEqual(HOLD_WHEEL, { SLACK: 25, BAND: 64, HUB: 30, GAP: 4, MARGIN: 8, PUSH: 6, OUT: 5, CAPTION: 48, REACH: 64 });
});

test('full wheel of four on a phone: span, radii and label width', () => {
  const g = holdWheelGeometry('full', 4, phone);
  assert.equal(g.full, true);
  assert.equal(g.n, 4);
  assert.equal(g.span, 90);
  assert.equal(mid(g), 86);
  assert.equal(g.R0, 54);
  assert.equal(g.R1, 118);
  assert.equal(g.R, 126);
  const chord = 2 * (86 + HOLD_WHEEL.OUT) * Math.sin((45 * Math.PI) / 180);
  assert.equal(g.labelW, Math.min(84, chord - 4));
});

test('a big wheel is limited by the width on a narrow screen and by the 136 cap on 1280 px', () => {
  const small = { width: 320, height: 640 };
  assert.equal(mid(holdWheelGeometry('full', 12, phone)), 136);
  const phoneRing = holdWheelGeometry('full', 12, small);
  assert.equal(mid(phoneRing), 320 / 2 - 8 - 6 - 2 - 32);
  assert.equal(phoneRing.R, mid(phoneRing) + 32 + 6 + 2);
  const wide = holdWheelGeometry('full', 12, desktop);
  assert.equal(mid(wide), 136);
  assert.equal(wide.span, 30);
  assert.equal(wide.R, 136 + 32 + 8);
  assert.ok(2 * phoneRing.R <= small.width);
});

test('label width is clamped between 40 and 84', () => {
  assert.equal(holdWheelGeometry('full', 2, desktop).labelW, 84);
  const crowded = holdWheelGeometry('full', 12, { width: 320, height: 640 });
  assert.ok(crowded.labelW >= 40 && crowded.labelW < 84);
  assert.equal(holdWheelGeometry('full', 40, desktop).labelW, 40);
});

test('half wheel spans 180 degrees and the ring never drops below 86', () => {
  const g = holdWheelGeometry('half', 3, phone);
  assert.equal(g.full, false);
  assert.equal(g.span, 60);
  assert.equal(mid(g), 86);
  assert.equal(mid(holdWheelGeometry('half', 5, desktop)), (76 * 5) / Math.PI);
  assert.equal(holdWheelGeometry('half', 0, phone).span, 180);
});

test('angles: full wheel starts at the top, half wheel at the centre of its first wedge', () => {
  const full = holdWheelGeometry('full', 4, phone);
  assert.deepEqual([0, 1, 2, 3].map((i) => holdWheelAngle(full, i)), [90, 0, -90, -180]);
  const half = holdWheelGeometry('half', 3, phone);
  assert.deepEqual([0, 1, 2].map((i) => holdWheelAngle(half, i)), [150, 90, 30]);
});

test('index at an angle: the full wheel wraps, the half wheel clamps', () => {
  const full = holdWheelGeometry('full', 4, phone);
  assert.equal(holdWheelIndexAt(full, 90), 0);
  assert.equal(holdWheelIndexAt(full, 50), 0);
  assert.equal(holdWheelIndexAt(full, 44), 1);
  assert.equal(holdWheelIndexAt(full, 0), 1);
  assert.equal(holdWheelIndexAt(full, -90), 2);
  assert.equal(holdWheelIndexAt(full, 180), 3);
  assert.equal(holdWheelIndexAt(full, -180), 3);
  const half = holdWheelGeometry('half', 3, phone);
  assert.equal(holdWheelIndexAt(half, 179), 0);
  assert.equal(holdWheelIndexAt(half, 100), 1);
  assert.equal(holdWheelIndexAt(half, 1), 2);
  assert.equal(holdWheelIndexAt(half, -30), 2);
  assert.equal(holdWheelIndexAt(half, 400), 0);
});

test('the half wheel keeps a slack below the horizon, the full wheel has none', () => {
  const half = holdWheelGeometry('half', 3, phone);
  const r = mid(half);
  const at = (deg: number): [number, number] => [r * Math.cos((deg * Math.PI) / 180), -r * Math.sin((deg * Math.PI) / 180)];
  assert.equal(holdWheelNearestWedge(half, ...at(-10)), 2);
  assert.equal(holdWheelNearestWedge(half, ...at(-24)), 2);
  assert.equal(holdWheelNearestWedge(half, ...at(-26)), null);
  assert.equal(holdWheelNearestWedge(half, ...at(-90)), null);
  assert.equal(holdWheelNearestWedge(half, ...at(-156)), 0);
  assert.equal(holdWheelNearestWedge(half, ...at(-154)), null);
  const full = holdWheelGeometry('full', 4, phone);
  assert.equal(holdWheelNearestWedge(full, ...at(-90)), 2);
});

test('nearest wedge ignores the hub and gives up beyond the reach', () => {
  const g = holdWheelGeometry('full', 4, phone);
  assert.equal(holdWheelNearestWedge(g, 0, -(HOLD_WHEEL.HUB - 1)), null);
  assert.equal(holdWheelNearestWedge(g, 0, -HOLD_WHEEL.HUB), 0);
  assert.equal(holdWheelNearestWedge(g, 0, -(g.R1 + HOLD_WHEEL.REACH)), 0);
  assert.equal(holdWheelNearestWedge(g, 0, -(g.R1 + HOLD_WHEEL.REACH + 1)), null);
});

test('wedgeAt answers only on the ring and, on the half wheel, above the hub line', () => {
  const g = holdWheelGeometry('full', 4, phone);
  const r = mid(g);
  assert.equal(holdWheelWedgeAt(g, 0, -r), 0);
  assert.equal(holdWheelWedgeAt(g, r, 0), 1);
  assert.equal(holdWheelWedgeAt(g, 0, r), 2);
  assert.equal(holdWheelWedgeAt(g, -r, 0), 3);
  assert.equal(holdWheelWedgeAt(g, 0, -(g.R1 + 9)), null);
  assert.equal(holdWheelWedgeAt(g, 0, -(g.R0 - 5)), null);
  assert.equal(holdWheelWedgeAt(g, 0, 0), null);
  const half = holdWheelGeometry('half', 3, phone);
  assert.equal(holdWheelWedgeAt(half, 0, -r), 1);
  assert.equal(holdWheelWedgeAt(half, 0, r), null);
  assert.equal(holdWheelWedgeAt(half, r, 4), 2);
  assert.equal(holdWheelWedgeAt(half, r, 5), null);
});

test('hub clamps to the viewport edges and below the caption', () => {
  const g = holdWheelGeometry('full', 4, phone);
  const edge = g.R + HOLD_WHEEL.MARGIN;
  assert.deepEqual(holdWheelHub(g, 200, 400, phone), { cx: 200, cy: 400 });
  assert.deepEqual(holdWheelHub(g, 2, 400, phone), { cx: edge, cy: 400 });
  assert.deepEqual(holdWheelHub(g, 388, 400, phone), { cx: phone.width - edge, cy: 400 });
  assert.equal(holdWheelHub(g, 200, 5, phone).cy, edge + HOLD_WHEEL.CAPTION);
  assert.equal(holdWheelHub(g, 200, 840, phone).cy, phone.height - edge);
  const half = holdWheelGeometry('half', 3, phone);
  assert.equal(holdWheelHub(half, 200, 840, phone).cy, 840);
  assert.equal(holdWheelHub(half, 200, 5, phone).cy, half.R + HOLD_WHEEL.MARGIN + HOLD_WHEEL.CAPTION);
});

test('hub centres horizontally when the wheel does not fit the viewport', () => {
  const g = holdWheelGeometry('full', 12, desktop);
  assert.equal(holdWheelHub(g, 10, 300, { width: 200, height: 600 }).cx, 100);
});

test('aim blends the pointer toward the clamped hub as the finger leaves the origin', () => {
  const g = holdWheelGeometry('full', 4, phone);
  const origin = { x: 5, y: 400 };
  assert.equal(holdWheelAim(g, origin, 5, 400, phone), null);
  assert.equal(holdWheelAim(g, origin, 5, 400 - g.R0 - 20, phone), 3);
  assert.equal(holdWheelAim(g, origin, holdWheelHub(g, origin.x, origin.y, phone).cx, 330, phone), 0);
  const centred = { x: 200, y: 400 };
  assert.equal(holdWheelAim(g, centred, 260, 400, phone), 1);
  assert.equal(holdWheelAim(g, centred, 200, 460, phone), 2);
});

test('wedge path is a closed ring segment with the large-arc flag only past 180 degrees', () => {
  const g = holdWheelGeometry('full', 4, phone);
  assert.match(holdWheelWedgePath(g, holdWheelAngle(g, 0)), /^M[\d.-]+,[\d.-]+ A118,118 0 0 1 [\d.-]+,[\d.-]+ L[\d.-]+,[\d.-]+ A54,54 0 0 0 [\d.-]+,[\d.-]+ Z$/);
  const one = holdWheelGeometry('full', 1, phone);
  assert.match(holdWheelWedgePath(one, 90), / 0 1 1 /);
});
