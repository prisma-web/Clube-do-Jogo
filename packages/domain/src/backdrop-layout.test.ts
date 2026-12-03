import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backdropLeans,
  backdropPanelAt,
  backdropPanelFrame,
  backdropPanelOutline,
  backdropScale,
  framingAfterPan,
  framingAfterZoom,
  type BackdropBand,
} from './backdrop-layout';
import { DEFAULT_FRAMING, FRAMING_ZOOM_MAX, type BackdropFraming } from './backdrop-tones';
import { coverSize, type FrameSize } from './cover-framing';

const near = (actual: number, expected: number, label: string) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} ≠ ${expected}`);

test('leans: one per seam, alternating sides, stable for a seed', () => {
  assert.deepEqual(backdropLeans(1, 'perfil'), []);
  const leans = backdropLeans(5, 'perfil');
  assert.equal(leans.length, 4);
  assert.deepEqual(backdropLeans(5, 'perfil'), leans);
  for (let index = 1; index < leans.length; index++) assert.ok(Math.sign(leans[index]) === -Math.sign(leans[index - 1]));
  for (const lean of leans) assert.ok(Math.abs(lean) >= 0.45 && Math.abs(lean) <= 1.55);
});

const band: BackdropBand = { width: 400, height: 200, cut: 48, leans: [1, -1] };

test('outline: the slanted seams the clip path draws', () => {
  assert.deepEqual(backdropPanelOutline(band, 0), [
    { x: 0, y: 0 },
    { x: 400 / 3 + 48, y: 0 },
    { x: 400 / 3 - 48, y: 200 },
    { x: 0, y: 200 },
  ]);
  const last = backdropPanelOutline(band, 2);
  near(last[0].x, 800 / 3 - 48, 'top of the last seam');
  near(last[3].x, 800 / 3 + 48, 'bottom of the last seam');
  assert.equal(last[1].x, 400);
});

test('hit test follows the slant: the same x belongs to different panels at the top and the bottom', () => {
  const x = 400 / 3 + 20;
  assert.equal(backdropPanelAt(band, { x, y: 0 }), 0);
  assert.equal(backdropPanelAt(band, { x, y: 200 }), 1);
  assert.equal(backdropPanelAt(band, { x: -10, y: 50 }), 0);
  assert.equal(backdropPanelAt(band, { x: 999, y: 50 }), 2);
  assert.equal(backdropPanelAt({ ...band, leans: [] }, { x: 300, y: 10 }), 0);
});

test('frame: each picture is a third wide plus the cut on both sides', () => {
  assert.deepEqual(backdropPanelFrame(band, 1), { left: 400 / 3 - 96, width: 400 / 3 + 192, height: 200 });
});

function screenX(framing: BackdropFraming, contentX: number, frame: FrameSize, image: FrameSize) {
  const scale = backdropScale(framing.zoom);
  const room = coverSize(frame, image).width * scale - frame.width;
  return scale * contentX - framing.x * room;
}

const FRAME = { width: 230, height: 200 };
const POSTER = { width: 600, height: 800 };
const WIDE = { width: 1600, height: 900 };

test('pan: the picture moves exactly with the finger until an edge', () => {
  for (const image of [POSTER, WIDE]) {
    for (const zoom of [1, 1.6, FRAMING_ZOOM_MAX]) {
      const start = { x: 0.5, y: 0.4, zoom };
      const moved = framingAfterPan(start, { x: 8, y: -6 }, FRAME, image);
      near(screenX(moved, 100, FRAME, image) - screenX(start, 100, FRAME, image), 8, `${image.width}x${image.height} zoom ${zoom}`);
      assert.equal(moved.zoom, zoom);
    }
  }
  assert.deepEqual(framingAfterPan(DEFAULT_FRAMING, { x: 5000, y: -5000 }, FRAME, POSTER), { x: 0, y: 1, zoom: 1 });
});

test('zoom keeps the point under the fingers in place and stays within the limits', () => {
  const start = { x: 0.4, y: 0.3, zoom: 1.2 };
  const at = { x: 150, y: 80 };
  const zoomed = framingAfterZoom(start, 1.8, at, FRAME, WIDE);
  const content = (at.x + start.x * (coverSize(FRAME, WIDE).width * backdropScale(1.2) - FRAME.width)) / backdropScale(1.2);
  near(screenX(zoomed, content, FRAME, WIDE), at.x, 'point under the pinch');
  assert.equal(framingAfterZoom(start, 9, at, FRAME, WIDE).zoom, FRAMING_ZOOM_MAX);
  assert.equal(framingAfterZoom(start, 0.2, at, FRAME, WIDE).zoom, 1);
  const centred = framingAfterZoom({ x: 0.5, y: 0.5, zoom: 1 }, 2, { x: FRAME.width / 2, y: FRAME.height / 2 }, FRAME, POSTER);
  near(centred.x, 0.5, 'zoom at the centre keeps x');
  near(centred.y, 0.5, 'zoom at the centre keeps y');
});
