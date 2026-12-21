import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mock, test } from 'node:test';
import { DECK_TAG, DECK_TAG_COLORS, SWIPE_DOWN, SWIPE_X, type VoteChoice } from '@clube-do-jogo/domain';

const require = createRequire(import.meta.url);
const kitDir = `${process.cwd()}/node_modules/canvaskit-wasm/bin/full/`;
const CanvasKitInit = require(`${kitDir}canvaskit.js`) as (options: { locateFile: (file: string) => string }) => Promise<unknown>;
const { JsiSkApi } = require('@shopify/react-native-skia/lib/commonjs/skia/web/JsiSkia') as { JsiSkApi: (kit: unknown) => typeof import('@shopify/react-native-skia').Skia };
const types = require('@shopify/react-native-skia/lib/commonjs/skia/types') as typeof import('@shopify/react-native-skia');
const { AlphaType, ColorType } = types;

const Skia = JsiSkApi(await CanvasKitInit({ locateFile: (file) => kitDir + file }));
mock.module('@shopify/react-native-skia', { namedExports: { ...types, Skia } });
const { drawGlows, drawTags, glowStrength, makeTags } = await import('../../apps/mobile/src/areas/voting/deck/tags');

const SCREEN = { x: 0, y: 0, width: 400, height: 800 };
const CARD = { width: 300, height: 420 };
const tags = makeTags(CARD.width, SCREEN);
const hex = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));

function paint(draw: (canvas: ReturnType<NonNullable<ReturnType<typeof Skia.Surface.Make>>['getCanvas']>) => void) {
  const surface = Skia.Surface.Make(SCREEN.width, SCREEN.height);
  assert.ok(surface);
  const canvas = surface.getCanvas();
  const points: number[] = [];
  const drawPoints = canvas.drawPoints.bind(canvas);
  canvas.drawPoints = (mode, list, ink) => {
    points.push(list.length);
    drawPoints(mode, list, ink);
  };
  draw(canvas);
  const image = surface.makeImageSnapshot();
  const pixels = image.readPixels(0, 0, { width: SCREEN.width, height: SCREEN.height, alphaType: AlphaType.Unpremul, colorType: ColorType.RGBA_8888 });
  assert.ok(pixels instanceof Uint8Array);
  return { at: (x: number, y: number) => [...pixels.slice((y * SCREEN.width + x) * 4, (y * SCREEN.width + x) * 4 + 4)], all: pixels, points };
}

const drag: Record<VoteChoice, [number, number]> = { would_play: [SWIPE_X, 0], would_not_play: [-SWIPE_X, 0], neutral: [0, SWIPE_DOWN] };

test('at the vote point the whole pixel word is drawn in its own colours, never with an empty batch of pixels', () => {
  for (const choice of ['would_play', 'would_not_play', 'neutral'] as const) {
    const [x, y] = drag[choice];
    const shot = paint((canvas) => drawTags(canvas, tags, x, y, CARD.width, CARD.height, SCREEN.width / 2, 0, 1, false));
    assert.ok(shot.points.length >= 3 && shot.points.every((count) => count > 0));
    const want = hex(DECK_TAG_COLORS[choice].tone);
    let found = false;
    for (let i = 0; i < shot.all.length && !found; i += 4) found = shot.all[i + 3] === 255 && Math.abs(shot.all[i] - want[0]) + Math.abs(shot.all[i + 1] - want[1]) + Math.abs(shot.all[i + 2] - want[2]) < 6;
    assert.ok(found, `${choice} shows its tone`);
    const ink = hex(DECK_TAG.ink);
    let outlined = false;
    for (let i = 0; i < shot.all.length && !outlined; i += 4) outlined = shot.all[i + 3] === 255 && shot.all[i] === ink[0] && shot.all[i + 1] === ink[1] && shot.all[i + 2] === ink[2];
    assert.ok(outlined, `${choice} has its dark outline`);
  }
});

test('while the pixels are still arriving only part of the word is drawn, and nothing before the drag', () => {
  const count = (x: number) => paint((canvas) => drawTags(canvas, tags, x, 0, CARD.width, CARD.height, SCREEN.width / 2, 0, 1, false)).points.reduce((sum, n) => sum + n, 0);
  assert.equal(count(0), 0);
  assert.ok(count(SWIPE_X * 0.35) < count(SWIPE_X));
  assert.ok(count(SWIPE_X * 0.35) > 0);
});

test('the blink at the vote point paints the word white for a moment', () => {
  const white = (popping: number) => {
    const shot = paint((canvas) => drawTags(canvas, tags, SWIPE_X, 0, CARD.width, CARD.height, SCREEN.width / 2, popping, 1, false));
    let n = 0;
    for (let i = 0; i < shot.all.length; i += 4) if (shot.all[i + 3] === 255 && shot.all[i] === 255 && shot.all[i + 1] === 255 && shot.all[i + 2] === 255) n++;
    return n;
  };
  assert.ok(white(1) > 0);
  assert.equal(white(0), 0);
});

test('dragged to the side, the word moves back over the card so it ends inside the screen', () => {
  const shot = paint((canvas) => {
    canvas.translate((SCREEN.width - CARD.width) / 2 + SWIPE_X * 1.5, 100);
    drawTags(canvas, tags, SWIPE_X * 1.5, 0, CARD.width, CARD.height, SCREEN.width / 2, 0, 1, false);
  });
  let right = 0;
  for (let i = 0; i < shot.all.length; i += 4) if (shot.all[i + 3] > 0) right = Math.max(right, (i / 4) % SCREEN.width);
  assert.ok(right > SCREEN.width * 0.7 && right <= SCREEN.width - 20, `the word ends at ${right}`);
});

test('the screen edge on the side of the vote lights up, the other edge stays dark', () => {
  const strength = { would_play: 0, would_not_play: 0, neutral: 0 };
  glowStrength(tags, SWIPE_X, 0, 1, false, strength);
  assert.ok(strength.would_play > 0.9 && strength.would_not_play === 0 && strength.neutral === 0);
  const shot = paint((canvas) => drawGlows(canvas, tags, strength));
  assert.ok(shot.at(SCREEN.width - 1, SCREEN.height * 0.42)[3] > 150);
  assert.equal(shot.at(0, SCREEN.height * 0.42)[3], 0);
  const leaving = { would_play: 0, would_not_play: 0, neutral: 0 };
  glowStrength(tags, SCREEN.width * 2, 0, 1, true, leaving);
  assert.equal(leaving.would_play, 0);
});
