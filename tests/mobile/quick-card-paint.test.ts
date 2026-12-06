import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUICK_CARD_FOILS, QUICK_DECK_ENTRANCE, quickCardStyle } from '@clube-do-jogo/domain';
import { cardTilt, enamel, foilPaint, hoursLabel, hsl, hueBands, repeatingLinear, tiltMagnitude } from '../../apps/mobile/src/features/voting/card-paint';
import {
  entranceTotal,
  flipPose,
  frontShowing,
  offPose,
  phase,
  pileDepthOffset,
  stackDim,
  stackPose,
  tightPose,
} from '../../apps/mobile/src/features/voting/deck-entrance';

function stopsOf(gradient: string): string[] {
  return gradient.slice(gradient.indexOf(',') + 1, -1).split(/,\s(?![^(]*\))/).map(stop => stop.trim());
}

test('hsl gives the CSS colour as rgba, wrapping the hue', () => {
  assert.equal(hsl(0, 100, 50), 'rgba(255, 0, 0, 1)');
  assert.equal(hsl(240, 100, 50, 0.5), 'rgba(0, 0, 255, 0.5)');
  assert.equal(hsl(-240, 100, 50), hsl(120, 100, 50));
  assert.equal(hsl(272, 0, 40), 'rgba(102, 102, 102, 1)');
});

test('a repeating gradient is spelled out as one linear gradient that covers the whole line', () => {
  const gradient = repeatingLinear(115, [['#000', 0], ['#fff', 10], ['#000', 20]]);
  assert.match(gradient, /^linear-gradient\(115deg, /);
  const stops = stopsOf(gradient);
  assert.equal(stops[0], '#000 0%');
  assert.equal(stops[1], '#fff 10%');
  assert.ok(stops.includes('#000 100%'));
  assert.equal(stops.length, 15);
});

test('hue bands repeat the six hues over the period the prototype uses', () => {
  const stops = stopsOf(hueBands(30, 120, 12, 80, 30));
  assert.equal(stops[0], `${hsl(30, 80, 30)} 0%`);
  assert.equal(stops[6], `${hsl(390, 80, 30)} 12%`);
  assert.equal(stops[7], `${hsl(30, 80, 30)} 12%`);
});

test('every foil paints moving layers, an edge and keeps gold only on the gold foil', () => {
  for (const foil of QUICK_CARD_FOILS) {
    const paint = foilPaint(foil, 123456789, 'full');
    assert.ok(paint.art.length + paint.band.length > 0, foil);
    assert.ok(paint.edge.gradient?.startsWith('linear-gradient('), foil);
    assert.equal(paint.gold, foil === 'gold');
    for (const layer of [...paint.art, ...paint.band, ...paint.under]) {
      assert.ok(layer.gradient || layer.texture, foil);
      assert.ok(layer.o0 >= 0 && layer.o0 <= layer.o1 && layer.o1 <= 1, foil);
    }
  }
});

test('the reverse foil shines on the frame in layout A and behind the cover in layout B', () => {
  const a = foilPaint('reverse', 42, 'full');
  const b = foilPaint('reverse', 42, 'window');
  assert.equal(a.band.length, 2);
  assert.equal(a.under.length, 0);
  assert.equal(b.band.length, 0);
  assert.equal(b.under.length, 2);
  assert.equal(a.art.length, 0);
});

test('stars and the prism crosshatch come from textures, tinted where the prototype colours them', () => {
  assert.equal(foilPaint('cosmos', 1, 'full').art[0].texture, 'stars');
  assert.equal(foilPaint('gold', 1, 'full').art[1].tint, 'rgb(255, 222, 140)');
  const prism = foilPaint('prism', 7, 'full').art[1];
  assert.equal(prism.texture, 'hatch');
  assert.equal(prism.tint, hsl(7 + 180, 100, 85));
});

test('the same game always gets the same foil paint', () => {
  const style = quickCardStyle('game-1');
  assert.deepEqual(foilPaint(style.foil, style.seed, 'bleed'), foilPaint(style.foil, style.seed, 'bleed'));
});

test('the drag tilts the card up to the limits and the foil lights up with it', () => {
  assert.deepEqual(cardTilt(0, 0, 300, 420), { nx: 0, ny: 0 });
  assert.deepEqual(cardTilt(165, -105, 300, 420), { nx: 1, ny: -0.5 });
  assert.deepEqual(cardTilt(-900, 900, 300, 420), { nx: -1, ny: 1 });
  assert.equal(tiltMagnitude(0, 0), 0);
  assert.equal(tiltMagnitude(1, 1), 1);
  assert.equal(tiltMagnitude(0.4, 0), 0.5);
});

test('the year gem uses the game colour, or gold on the gold foil', () => {
  assert.deepEqual(enamel(200, false), { high: hsl(200, 55, 34), low: hsl(200, 62, 12) });
  assert.deepEqual(enamel(200, true), { high: '#6b4a14', low: '#24170a' });
});

test('duration shows whole hours with no tilde', () => {
  assert.equal(hoursLabel(32.4), '32 h');
  assert.equal(hoursLabel(0.2), '1 h');
});

test('the opening lasts as the shared timeline says, or a short fade with reduced motion', () => {
  assert.equal(entranceTotal(false), 1590);
  assert.equal(entranceTotal(true), QUICK_DECK_ENTRANCE.reducedDuration);
  assert.equal(phase(0, 720, 520), 0);
  assert.equal(phase(980, 720, 520), 0.5);
  assert.equal(phase(5000, 720, 520), 1);
});

test('the pile starts face down, turns over in one go and lands flat at its size', () => {
  assert.equal(flipPose(0).angle, -180);
  assert.equal(frontShowing(flipPose(0).angle), false);
  const middle = flipPose(0.45);
  assert.equal(middle.angle, -95);
  assert.equal(middle.lift, 30);
  assert.ok(middle.scale > 1 + QUICK_DECK_ENTRANCE.flipLift);
  assert.deepEqual(flipPose(1), { angle: 0, lift: 0, tilt: 0, scale: 1 });
  assert.equal(frontShowing(flipPose(1).angle), true);
});

test('cards lower in the pile sit nearer while it is face down and show their edges mid-flip', () => {
  assert.ok(pileDepthOffset(5, -180).scale > pileDepthOffset(0, -180).scale);
  assert.ok(Math.abs(pileDepthOffset(0, -180).x) < 1e-9);
  assert.ok(Math.abs(pileDepthOffset(5, -90).x) > 15);
  assert.ok(Math.abs(pileDepthOffset(5, 0).scale - 1100 / 1116) < 1e-9);
});

test('the fan ends on the resting stack and deeper cards hide behind the third', () => {
  assert.deepEqual(stackPose(0), { x: 0, y: 0, r: 0, s: 1 });
  assert.deepEqual(stackPose(4), stackPose(2));
  assert.equal(stackDim(0), 0);
  assert.equal(stackDim(5), stackDim(2));
  const tight = tightPose(987654);
  assert.ok(Math.abs(tight.x) <= 1.5 && Math.abs(tight.r) <= 1.4);
  const off = offPose(987654, 600);
  assert.equal(off.y, 600);
  assert.ok(Math.abs(off.r) >= 14);
});
