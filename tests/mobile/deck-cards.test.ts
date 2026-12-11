import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUICK_CARD_GLARE, QUICK_DECK_ENTRANCE, QUICK_DECK_STACK, QUICK_DECK_TILT, quickCardFoilRecipe, quickCardStyle, type QuickCardFoilLayer } from '@clube-do-jogo/domain';
import { nextToCapture, parseRawHeader, RAW_HEADER_MAX, spriteKey } from '../../apps/mobile/src/areas/voting/deck/capture';
import { cardPose, cardTilt, entranceTotal, pileSteps, STACK_PERSPECTIVE, stackSteps, type Step } from '../../apps/mobile/src/areas/voting/deck/entrance';
import { bandPeriod, cardFoilPlan, cssGradientLine, foilMotion, foilPlan, HOT_DAMPING, paintShapes } from '../../apps/mobile/src/areas/voting/deck/foil';
import { CARD_EDGE, CARD_RATIO } from '../../apps/mobile/src/areas/voting/deck/geometry';

const near = (actual: number, expected: number, message?: string) => assert.ok(Math.abs(actual - expected) < 1e-6, message ?? `${actual} ≠ ${expected}`);
const box = { x: 0, y: 0, width: 200, height: 100 };

function gameWithFoil(foil: string): string {
  for (let i = 0; i < 10_000; i++) if (quickCardStyle(`game-${i}`).foil === foil) return `game-${i}`;
  throw new Error(`no game with foil ${foil}`);
}

test('a CSS linear gradient runs through the box centre and reaches the corners, as the browser draws it', () => {
  const across = cssGradientLine(90, box);
  [across.from[0], across.from[1], across.to[0], across.to[1], across.length].forEach((value, i) => near(value, [0, 50, 200, 50, 200][i]));
  const down = cssGradientLine(180, box);
  near(down.from[0], 100);
  near(down.from[1], 0);
  near(down.to[1], 100);
  const diagonal = cssGradientLine(45, { x: 0, y: 0, width: 100, height: 100 });
  near(diagonal.from[0], 0);
  near(diagonal.from[1], 100);
  near(diagonal.to[0], 100);
  near(diagonal.to[1], 0);
});

test('repeating foil bands become one period of stops that the shader repeats, not hundreds of stops', () => {
  const stops = [
    { color: 'transparent', at: 0, to: 1.2 },
    { color: 'rgba(255,255,255,.34)', at: 1.2, to: 1.36 },
  ];
  const [shape] = paintShapes({ kind: 'bands', angle: 90, stops }, box);
  assert.equal(shape.kind, 'linear');
  if (shape.kind !== 'linear') return;
  assert.equal(shape.repeat, true);
  assert.equal(bandPeriod(stops), 1.36);
  near(shape.to[0] - shape.from[0], 200 * 0.0136);
  assert.equal(shape.positions.length, 4);
  near(shape.positions[3], 1);
  assert.deepEqual(shape.colors, ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'rgba(255, 255, 255, 0.34)', 'rgba(255, 255, 255, 0.34)']);
});

test('spots are ellipses sized in percent of the layer box and stars tile in percent of it', () => {
  const [spot] = paintShapes({ kind: 'spots', spots: [{ w: 26, h: 18, x: 30, y: 35, color: '#ffffff' }] }, box);
  assert.equal(spot.kind, 'radial');
  if (spot.kind !== 'radial') return;
  assert.deepEqual(spot.center, [60, 35]);
  near(spot.radius, 52);
  near(spot.scaleY, 18 / 52);
  const [star] = paintShapes({ kind: 'stars', color: '#ffffff', stars: [{ x: 50, y: 25, r: 1.5, tileW: 10, tileH: 20 }] }, box);
  assert.equal(star.kind, 'dots');
  if (star.kind !== 'dots') return;
  assert.deepEqual([star.tile, star.at, star.radius], [[20, 20], [10, 5], 1.5]);
});

test('layer paints keep the stacking of the old views: CSS order puts the first on top, a paint blend draws the first underneath', () => {
  const first = { kind: 'glow', stops: [{ color: '#ff0000', at: 0 }] } as const;
  const second = { kind: 'glow', stops: [{ color: '#0000ff', at: 0 }] } as const;
  const layer: QuickCardFoilLayer = { blend: 'screen', paints: [first, second], mx: 10, my: 5, o0: 0.2, o1: 0.9 };
  const stacked = foilPlan(layer, box, false);
  assert.equal(stacked.mix, 'srcOver');
  assert.deepEqual(
    stacked.shapes.map((shape) => (shape.kind === 'radial' ? shape.colors[0] : null)),
    ['#0000ff', '#ff0000'],
  );
  const blended = foilPlan({ ...layer, paintBlend: 'multiply' }, box, true);
  assert.equal(blended.mix, 'multiply');
  assert.equal(blended.shapes[0].kind === 'radial' && blended.shapes[0].colors[0], '#ff0000');
  assert.equal(blended.blend, 'screen');
  assert.equal(blended.damping, HOT_DAMPING);
});

test('a card plans its edge on the ring box, its foil on the face box, and a band only for frame foils', () => {
  const width = 300;
  const height = width * CARD_RATIO;
  const rainbow = cardFoilPlan(gameWithFoil('rainbow'), width);
  assert.deepEqual(rainbow.edge.box, { x: -width / 2, y: -height / 2, width: width * 2, height: height * 2 });
  assert.deepEqual(rainbow.art[0].box, { x: CARD_EDGE - width / 2, y: CARD_EDGE - height / 2, width: width * 2, height: height * 2 });
  assert.equal(rainbow.art[0].damping, HOT_DAMPING);
  assert.equal(rainbow.art[1].damping, 1);
  assert.equal(rainbow.band, null);
  assert.equal(rainbow.glare.length, QUICK_CARD_GLARE.length);
  assert.ok(rainbow.glare.every((layer) => layer.damping === 1));
  const reverse = cardFoilPlan(gameWithFoil('reverse'), width);
  assert.equal(reverse.art.length, 0);
  assert.equal(reverse.frame.length, quickCardFoilRecipe('reverse', quickCardStyle(gameWithFoil('reverse')).seed).frame.length);
  near(reverse.band ?? 0, width * 0.034);
});

test('foil rests at its base opacity and slides with the tilt like the old animated layers', () => {
  const plan = { mx: 30, my: 22, o0: 0.16, o1: 0.95, damping: HOT_DAMPING };
  assert.deepEqual(foilMotion(plan, 300, 400, 0, 0), { dx: 0, dy: 0, opacity: 0.16 * HOT_DAMPING });
  const tilted = foilMotion(plan, 300, 400, 1, -0.5);
  near(tilted.dx, 0.3 * 300 * 2);
  near(tilted.dy, -0.22 * 400 * 2 * 0.5);
  near(tilted.opacity, 0.95 * HOT_DAMPING);
});

const ascii = (text: string, tail: number[] = []) => Uint8Array.from([...text].map((char) => char.charCodeAt(0)).concat(tail));

test('a raw capture file starts with its pixel size; the pixels begin right after the bar', () => {
  assert.deepEqual(parseRawHeader(ascii('945:1320|', [255, 0, 0, 255])), { width: 945, height: 1320, offset: 9 });
  assert.ok(ascii('99999:99999|').length <= RAW_HEADER_MAX);
  assert.equal(parseRawHeader(ascii('945:1320', [255, 0])), null);
  assert.equal(parseRawHeader(ascii('0:3|')), null);
  assert.equal(parseRawHeader(ascii('a:b|')), null);
  assert.equal(spriteKey('g1', 300.04), spriteKey('g1', 300));
  assert.notEqual(spriteKey('g1', 300), spriteKey('g1', 310));
});

test('cards are captured in deck order, skipping ones still waiting for their cover and ones already taken', () => {
  const items = ['a', 'b', 'c', 'd'];
  assert.equal(nextToCapture(items, (id) => id, (id) => id !== 'a', (id) => id === 'b'), 'c');
  assert.equal(nextToCapture(items, (id) => id, () => true, () => true), null);
});

function compose(steps: Step[], point: [number, number]): [number, number] {
  let [x, y] = point;
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if ('translateX' in step) x += step.translateX;
    else if ('translateY' in step) y += step.translateY;
    else if ('scale' in step) [x, y] = [x * step.scale, y * step.scale];
    else if ('rotate' in step) [x, y] = [x * Math.cos(step.rotate) - y * Math.sin(step.rotate), x * Math.sin(step.rotate) + y * Math.cos(step.rotate)];
  }
  return [x, y];
}

test('a resting stack card sits at its place in the pile, turned around the bottom centre like the old views', () => {
  const width = 300;
  const height = 420;
  const place = QUICK_DECK_STACK[1];
  const steps = stackSteps({ px: place.x, py: place.y, pr: place.rotate, ps: place.scale, x: 0, y: 0 }, false, false, width, height);
  assert.ok(steps.some((step) => 'perspective' in step && step.perspective === STACK_PERSPECTIVE));
  const flat = steps.filter((step) => !('perspective' in step) && !('rotateX' in step) && !('rotateY' in step));
  const pivot = compose(flat, [width / 2, height]);
  near(pivot[0], width / 2 + place.x);
  near(pivot[1], height + place.y);
});

test('only the cards in play tilt; reduced motion keeps the foil lit but the card flat', () => {
  assert.deepEqual(cardTilt(90, -130, false, false), { nx: 0, ny: 0 });
  assert.deepEqual(cardTilt(90, -130, true, false), { nx: 0.5, ny: -0.5 });
  assert.deepEqual(cardTilt(900, 900, true, false), { nx: 1, ny: 1 });
  assert.deepEqual(cardTilt(90, -130, true, true), { nx: 0.22, ny: -0.16 });
  const reduced = stackSteps({ px: 0, py: 0, pr: 0, ps: 1, x: 90, y: -130 }, true, true, 300, 420);
  assert.ok(reduced.every((step) => !('rotateX' in step) || step.rotateX === 0));
  const tilted = stackSteps({ px: 0, py: 0, pr: 0, ps: 1, x: 90, y: -130 }, true, false, 300, 420);
  const rotateY = tilted.find((step): step is { rotateY: number } => 'rotateY' in step);
  near(rotateY?.rotateY ?? 0, ((0.5 * QUICK_DECK_TILT.x) * Math.PI) / 180);
});

test('at the end of the deal every pile card faces up at its stack place, so the live stack takes over without a jump', () => {
  const t = entranceTotal(false);
  const identity = (p: number) => p;
  for (let depth = 0; depth < QUICK_DECK_ENTRANCE.maxCards; depth++) {
    const pose = cardPose(t, depth, 12345, identity, identity);
    const place = QUICK_DECK_STACK[Math.min(depth, QUICK_DECK_STACK.length - 1)];
    assert.deepEqual(pose, { x: place.x, y: place.y, r: place.rotate, s: place.scale });
    const steps = pileSteps(t, depth, 'front', pose, 300, 420);
    const flip = steps.find((step): step is { rotateY: number } => 'rotateY' in step);
    near(flip?.rotateY ?? 1, 0);
  }
});
