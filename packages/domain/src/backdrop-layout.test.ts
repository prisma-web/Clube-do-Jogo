import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BACKDROP_BASE_SCALE,
  COVER_CURVE,
  backdropBackRect,
  backdropCoverRect,
  backdropLevel,
  backdropWholeRect,
  backdropLeans,
  backdropPanelAt,
  backdropPanelFrame,
  backdropPanelOutline,
  backdropScale,
  cutGrip,
  cutGripAt,
  leanAfterDrag,
  leanCut,
  framingAfterPan,
  framingAfterZoom,
  framingZoomMin,
  type BackdropBand,
  type BackdropFrame,
} from './backdrop-layout';
import { DEFAULT_FRAMING, FRAMING_ZOOM_MAX, type BackdropFraming } from './backdrop-tones';
import { coverSize, type FrameSize } from './cover-framing';

const near = (actual: number, expected: number, label: string) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} ≠ ${expected}`);

test('the curve under the cover clears the avatar at three quarters of its height, and starts below its top', () => {
  const { below, radiusY, clear } = COVER_CURVE;
  assert.ok(Math.abs(1 + below - radiusY * clear - 0.75) < 0.01);
  assert.ok(1 + below - radiusY > 0.4);
});

test('leans: one per seam, alternating sides, stable for a seed', () => {
  assert.deepEqual(backdropLeans(1, 'perfil'), []);
  const leans = backdropLeans(5, 'perfil');
  assert.equal(leans.length, 4);
  assert.deepEqual(backdropLeans(5, 'perfil'), leans);
  for (let index = 1; index < leans.length; index++) assert.ok(Math.sign(leans[index]) === -Math.sign(leans[index - 1]));
  for (const lean of leans) assert.ok(Math.abs(lean) >= 0.45 && Math.abs(lean) <= 1.55);
});

test('cuts: chosen ones replace the automatic lean, the others stay', () => {
  const leans = backdropLeans(5, 'perfil');
  assert.deepEqual(backdropLeans(5, 'perfil', [0, -120]), [0, -1.2, leans[2], leans[3]]);
  assert.deepEqual(backdropLeans(2, 'perfil', [150, 20, 30]), [1.5]);
  assert.deepEqual(leanCut([0.5, -1.234], 0, 9), [200, -123]);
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
  assert.deepEqual(backdropPanelFrame(band, 1), { left: 400 / 3 - 96, width: 400 / 3 + 192, height: 200, slot: 400 / 3 });
});

function screenX(framing: BackdropFraming, contentX: number, frame: BackdropFrame, image: FrameSize) {
  const scale = backdropScale(framing.zoom, frame, image);
  const room = coverSize(frame, image).width * scale - frame.width;
  return scale * contentX - framing.x * room;
}

const FRAME = { width: 230, height: 200, slot: 130 };
const POSTER = { width: 600, height: 800 };
const WIDE = { width: 1600, height: 900 };

test('pan: the picture moves exactly with the finger until an edge', () => {
  for (const image of [POSTER, WIDE]) {
    for (const zoom of [0.5, 1, 1.6, FRAMING_ZOOM_MAX]) {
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
  const content = (at.x + start.x * (coverSize(FRAME, WIDE).width * backdropScale(1.2, FRAME, WIDE) - FRAME.width)) / backdropScale(1.2, FRAME, WIDE);
  near(screenX(zoomed, content, FRAME, WIDE), at.x, 'point under the pinch');
  assert.equal(framingAfterZoom(start, 9, at, FRAME, WIDE).zoom, FRAMING_ZOOM_MAX);
  const centred = framingAfterZoom({ x: 0.5, y: 0.5, zoom: 1 }, 2, { x: FRAME.width / 2, y: FRAME.height / 2 }, FRAME, POSTER);
  near(centred.x, 0.5, 'zoom at the centre keeps x');
  near(centred.y, 0.5, 'zoom at the centre keeps y');
});

test('zooming out stops when the whole cover shows inside the visible slot', () => {
  for (const image of [POSTER, WIDE]) {
    const smallest = framingAfterZoom({ x: 0.5, y: 0.5, zoom: 1 }, 0.01, { x: 115, y: 100 }, FRAME, image);
    assert.equal(smallest.zoom, framingZoomMin(FRAME, image));
    const scale = backdropScale(smallest.zoom, FRAME, image);
    const cover = coverSize(FRAME, image);
    assert.ok(cover.width * scale <= FRAME.slot + 1e-6 && cover.height * scale <= FRAME.height + 1e-6);
    near(Math.max((cover.width * scale) / FRAME.slot, (cover.height * scale) / FRAME.height), 1, 'it touches one side');
    near(backdropScale(0.1, FRAME, image), scale, 'a smaller saved zoom is drawn at the same size');
  }
  assert.equal(framingZoomMin(FRAME, null), 1);
});

test('grips: each sits on its cut, the nearest one answers and follows the finger', () => {
  const grip = cutGrip(band, 0);
  assert.equal(cutGripAt(band, { x: grip.x + 10, y: grip.y }, 24), 0);
  assert.equal(cutGripAt(band, { x: grip.x, y: band.height }, 24), null);
  const leans = [leanAfterDrag(band, band.leans[0], 20), band.leans[1]];
  assert.ok(Math.abs(cutGrip({ ...band, leans }, 0).x - grip.x - 20) < 1e-9);
});

test('the backdrop brightens dark covers and dims bright ones within limits, and waits at a middle level', () => {
  assert.equal(backdropLevel(null), 0.9);
  assert.equal(backdropLevel(undefined), 0.9);
  near(backdropLevel({ luminance: 0.3 }), 1, 'balanced');
  near(backdropLevel({ luminance: 0.01 }), 1.7, 'black');
  near(backdropLevel({ luminance: 0.9 }), 0.6, 'white');
});

test('a cover fills its panel box and zooms around its focus', () => {
  const box = { width: 200, height: 100 };
  const image = { width: 300, height: 400 };
  const plain = backdropCoverRect(box, image, { x: 0.5, y: 0, zoom: 1 / BACKDROP_BASE_SCALE });
  near(plain.x, 0, 'x');
  near(plain.y, 0, 'y');
  near(plain.width, 200, 'width');
  near(plain.height, 800 / 3, 'height');
  const zoomed = backdropCoverRect(box, image, { x: 0, y: 1, zoom: 2 });
  near(zoomed.x, 0, 'left edge stays at the focus');
  near(zoomed.y + zoomed.height, 100, 'bottom edge stays at the focus');
  near(zoomed.width, 200 * BACKDROP_BASE_SCALE * 2, 'width');
});

test('zoomed out, the blurred backing fills the box and the whole cover sits inside it at the focus', () => {
  const box = { width: 200, height: 100 };
  const image = { width: 300, height: 400 };
  const back = backdropBackRect(box, image);
  near(back.x + back.width / 2, 100, 'centred');
  near(back.width, 200 * BACKDROP_BASE_SCALE, 'scaled');
  const cut = 20;
  const whole = backdropWholeRect(box, image, { x: 1, y: 0.5, zoom: 0.1 }, cut);
  near(whole.height, 100, 'never smaller than the band height when that fits the slot');
  near(whole.width, 75, 'keeps the ratio');
  near(whole.x, 125, 'at the right edge');
  near(whole.y, 0, 'centred vertically');
  const wide = backdropWholeRect(box, { width: 400, height: 100 }, { x: 0.5, y: 0.5, zoom: 0.1 }, cut);
  near(wide.width, 120, 'never wider than the slot');
});
