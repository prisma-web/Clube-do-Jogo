import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUICK_CARD_GLARE, QUICK_DECK_TILT, quickCardFoilRecipe, quickCardStyle, type QuickCardFoilLayer } from '@clube-do-jogo/domain';
import { composeOrder, nextRetry, spriteKey, spritesToEvict, within } from '../../apps/mobile/src/areas/voting/deck/capture';
import { coverCrop, coverWindow, flowRows, letteringPlan, rowCount } from '../../apps/mobile/src/areas/voting/deck/card-layout';
import { cardPose, cardTilt, entranceTotal, impactTime, pileSteps, STACK_PERSPECTIVE, stackSteps, type Step } from '../../apps/mobile/src/areas/voting/deck/entrance';
import { tossedCard } from '../../apps/mobile/src/areas/voting/deck/finale-motion';
import { placeDust, placeStreaks, placeWisps } from '../../apps/mobile/src/areas/voting/deck/particle-motion';
import { bandPeriod, cardFoilPlan, cssGradientLine, foilMotion, foilPlan, motionAmount, motionStrength, HOT_DAMPING, paintShapes } from '../../apps/mobile/src/areas/voting/deck/foil';
import { CARD_RATIO, cardEdge } from '../../apps/mobile/src/areas/voting/deck/geometry';
import { DECK_FINALE, DECK_STYLE, DECK_TIMELINE as QUICK_DECK_ENTRANCE } from '../../apps/mobile/src/areas/voting/deck/style';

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
  assert.deepEqual(rainbow.art[0].box, { x: cardEdge(width) - width / 2, y: cardEdge(width) - height / 2, width: width * 2, height: height * 2 });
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

test('a phone held still shows the foil at its rest level; turning it raises the foil to the moving level', () => {
  const { foil } = DECK_STYLE;
  assert.equal(motionStrength(foil.strength, foil.moving, motionAmount(0, 0, foil.response)), foil.strength);
  assert.equal(motionStrength(foil.strength, foil.moving, motionAmount(0.6, -0.4, foil.response)), foil.moving);
  near(motionAmount(0.2, 0, foil.response), 0.2 * foil.response);
});

const card = (id: string) => ({ game: { id } });
const keyOf = (item: { game: { id: string } }, width: number) => spriteKey(item.game.id, width);

test('sprite keys ignore sub-pixel width noise but change with the card size', () => {
  assert.equal(spriteKey('g1', 300.04), spriteKey('g1', 300));
  assert.notEqual(spriteKey('g1', 300), spriteKey('g1', 310));
});

test('faces are painted top card first, interleaving the deck and the Votação tab, skipping painted and waiting ones', () => {
  const deck = { items: ['a', 'b', 'c'].map(card), width: 300 };
  const tab = { items: ['x', 'y'].map(card), width: 300 };
  const done = new Set([keyOf(card('a'), 300)]);
  const waiting = new Set([keyOf(card('x'), 300)]);
  const next = composeOrder([deck, tab], keyOf, (key) => done.has(key), (key) => !waiting.has(key));
  assert.equal(next?.item.game.id, 'b');
  done.add(keyOf(card('b'), 300));
  assert.equal(composeOrder([deck, tab], keyOf, (key) => done.has(key), (key) => !waiting.has(key))?.item.game.id, 'y');
  assert.equal(composeOrder([{ items: [card('a')], width: 0 }], keyOf, () => false, () => true), null);
});

test('a failed face is retried with growing waits, never given up for the session', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(nextRetry), [1000, 3000, 9000, 27000, 30000, 30000]);
});

test('the cache drops the least recently used faces but never one still on the stack or queued', () => {
  const keys = ['a', 'b', 'c', 'd', 'e'];
  const used = new Map([['a', 1], ['b', 5], ['c', 2], ['d', 4], ['e', 3]]);
  assert.deepEqual(spritesToEvict(keys, new Set(['a']), used, 3), ['c', 'e']);
  assert.deepEqual(spritesToEvict(keys, new Set(keys), used, 3), []);
  assert.deepEqual(spritesToEvict(keys, new Set(), used, 8), []);
});

test('genre tags and consoles wrap like the old flex rows', () => {
  const flow = flowRows([40, 50, 30], 100, 5);
  assert.deepEqual(flow, [{ index: 0, x: 0, row: 0 }, { index: 1, x: 45, row: 0 }, { index: 2, x: 0, row: 1 }]);
  assert.equal(rowCount(flow), 2);
  assert.deepEqual(flowRows([120], 100, 5), [{ index: 0, x: 0, row: 0 }]);
});

test('a cover fills its box like contentFit cover, anchored where the old image was', () => {
  assert.deepEqual(coverCrop(600, 900, { width: 300, height: 300 }, { x: 0.5, y: 0.4 }), { x: 0, y: 120, width: 600, height: 600 });
  assert.deepEqual(coverCrop(1000, 500, { width: 200, height: 200 }), { x: 250, y: 0, width: 500, height: 500 });
});

test('a wide cover sits in a window between the title and the facts, as the RN card laid it out', () => {
  const unit = 3;
  const plan = letteringPlan({ width: 297, height: 416 }, unit, { titleHeight: 40, gem: true, genreRows: 1, consoleRows: 1, hours: false });
  assert.equal(plan.top, unit * 4.4 + 40);
  assert.equal(plan.bottom, 416 - unit * 5 - (unit * 6 + unit * 4.6 + unit * 2.6));
  const win = coverWindow(plan.stage, 16 / 9);
  assert.ok(win.width <= plan.stage.width && win.y >= plan.stage.y && win.y + win.height <= plan.stage.y + plan.stage.height);
  assert.ok(Math.abs(win.width / win.height - 16 / 9) < 1e-9);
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
  const place = DECK_STYLE.stack[1];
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
    const place = DECK_STYLE.stack[Math.min(depth, DECK_STYLE.stack.length - 1)];
    assert.deepEqual(pose, { x: place.x, y: place.y, r: place.rotate, s: place.scale });
    const steps = pileSteps(t, depth, 'front', pose, 300, 420);
    const flip = steps.find((step): step is { rotateY: number } => 'rotateY' in step);
    near(flip?.rotateY ?? 1, 0);
  }
});

function recorder(count: number) {
  const sizes: number[] = [];
  const xforms = Array.from({ length: count }, () => ({ set: (scos: number, ssin: number) => void sizes.push(Math.hypot(scos, ssin)) }));
  const drawn = (place: () => void) => {
    sizes.length = 0;
    place();
    assert.equal(sizes.length, count);
    return sizes.filter((size) => size > 0).length;
  };
  return { xforms, drawn };
}

test('wisps only show while the charge gathers', () => {
  const { xforms, drawn } = recorder(12);
  const at = (t: number) => drawn(() => placeWisps(xforms, t, 100, 700, 0, 0, 300, 80));
  assert.equal(at(99), 0);
  assert.equal(at(700), 0);
  assert.ok(at(500) > 0);
});

test('streaks and dust start at the impact and are gone when their life ends', () => {
  const { xforms, drawn } = recorder(12);
  for (const place of [(t: number) => placeStreaks(xforms, t, 1000, 400, 0, 0, 300, 120), (t: number) => placeDust(xforms, t, 1000, 400, 0, 0, 300, 100, 70)]) {
    assert.equal(drawn(() => place(999)), 0);
    assert.ok(drawn(() => place(1100)) === 12);
    assert.equal(drawn(() => place(1400)), 0);
  }
});

test('the hit pause holds the impact pose and then carries on late by its length', () => {
  assert.equal(impactTime(1799, 1800, 50), 1799);
  assert.equal(impactTime(1800, 1800, 50), 1800);
  assert.equal(impactTime(1840, 1800, 50), 1800);
  assert.equal(impactTime(1900, 1800, 50), 1850);
});

test('the entrance impact finishes inside the entrance, so no effect is cut off', () => {
  assert.ok(QUICK_DECK_ENTRANCE.burstAt + DECK_STYLE.burst.hold + DECK_STYLE.burst.life <= entranceTotal(false));
});

test('every thrown card stays drawn until it has left the screen, within the finale', () => {
  const [width, height, reach] = [400, 900, 60];
  for (const fromY of [height * 0.25, height * 0.45, height * 0.65]) {
    for (let i = 0; i < DECK_FINALE.cards; i++) {
      let last: { y: number } | null = null;
      for (let t = 0; t <= DECK_FINALE.life; t += 8) {
        const card = tossedCard(i, t, width, height, fromY, reach);
        if (card.shown) last = card;
      }
      assert.ok(last && last.y - reach > height - 40, `card ${i} stops at ${last?.y}`);
      assert.equal(tossedCard(i, DECK_FINALE.life - DECK_FINALE.hold, width, height, fromY, reach).shown, false);
    }
  }
});

test('a cover that takes too long gives way to the face without it, and a quick one is used', async () => {
  assert.equal(await within(Promise.resolve('cover'), 50), 'cover');
  assert.equal(await within(new Promise<string>(() => {}), 5), null);
  await assert.rejects(within(Promise.reject(new Error('gone')), 50), /gone/);
});
