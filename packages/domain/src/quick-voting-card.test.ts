import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  QUICK_CARD_BACK,
  QUICK_CARD_FOILS,
  QUICK_CARD_GLARE,
  QUICK_CARD_PASS_MIN_SPEED,
  type QuickCardFoilRecipe,
  type QuickCardPaint,
  quickCardEnamel,
  quickCardFoilRecipe,
  quickCardGenreHue,
  quickCardPassAudible,
  quickCardLayout,
  quickCardSeed,
  quickCardStyle,
  quickCardTitle,
  quickDeckEntranceCards,
} from './quick-voting-card';
import { FLING_VELOCITY } from './quick-voting';

test('vertical covers fill the card, wider ones sit in a window or run edge to edge', () => {
  assert.equal(quickCardLayout(600 / 900), 'full');
  assert.equal(quickCardLayout(286 / 347), 'full');
  assert.equal(quickCardLayout(0.85), 'full');
  assert.equal(quickCardLayout(1), 'window');
  assert.equal(quickCardLayout(1.29), 'window');
  assert.equal(quickCardLayout(1.3), 'bleed');
  assert.equal(quickCardLayout(600 / 225), 'bleed');
  assert.equal(quickCardLayout(Number.NaN), 'full');
  assert.equal(quickCardLayout(0), 'full');
});

test('each game always gets the same foil, and the foils spread over many games', () => {
  const id = '85e1fc4b-fd83-5d22-942d-689625b149bd';
  assert.deepEqual(quickCardStyle(id), quickCardStyle(id));
  assert.equal(quickCardStyle(id).seed, quickCardSeed(id));
  const counts = new Map<string, number>();
  for (let index = 0; index < 600; index++) {
    const { foil } = quickCardStyle(`game-${index}`);
    counts.set(foil, (counts.get(foil) ?? 0) + 1);
  }
  assert.equal(counts.size, QUICK_CARD_FOILS.length);
  for (const count of counts.values()) assert.ok(count > 60, `foil count ${count}`);
});

test('genres keep their colour family and unknown genres get a stable colour', () => {
  assert.equal(quickCardGenreHue('RPG'), 272);
  assert.equal(quickCardGenreHue('JRPG por turnos'), 238);
  assert.equal(quickCardGenreHue('Survival horror'), 352);
  assert.equal(quickCardGenreHue('Tiro em primeira pessoa'), 204);
  assert.equal(quickCardGenreHue('Sandbox'), quickCardGenreHue('Sandbox'));
  assert.ok(quickCardGenreHue('Sandbox') >= 0 && quickCardGenreHue('Sandbox') < 360);
});

test('long titles are cut on a whole word and get a smaller size', () => {
  assert.deepEqual(quickCardTitle('Journey'), { text: 'Journey', size: 's' });
  assert.equal(quickCardTitle('Chrono Trigger').size, 's');
  assert.equal(quickCardTitle('Layton’s Mystery Journey: Katrielle').size, 'l');
  const long = quickCardTitle('Shin-chan: Me and the Professor on Summer Vacation – The Endless Seven-Day Journey');
  assert.equal(long.size, 'xl');
  assert.ok(long.text.endsWith('…'));
  assert.ok(long.text.length <= 61);
  assert.ok(!/\s…$/.test(long.text));
});

test('the opening stack shows the pending games up to six', () => {
  assert.equal(quickDeckEntranceCards(0), 0);
  assert.equal(quickDeckEntranceCards(2), 2);
  assert.equal(quickDeckEntranceCards(6), 6);
  assert.equal(quickDeckEntranceCards(40), 6);
});

test('a rainbow foil at a fixed seed is exactly the recipe the web has always painted', () => {
  const recipe = quickCardFoilRecipe('rainbow', 1);
  const expected: QuickCardFoilRecipe = {
    art: [
      {
        blend: 'color-dodge',
        paints: [
          {
            kind: 'bands',
            angle: 112,
            stops: [
              { color: { h: 1, s: 80, l: 30, a: 1 }, at: 0 },
              { color: { h: 61, s: 80, l: 30, a: 1 }, at: 1.67 },
              { color: { h: 121, s: 80, l: 30, a: 1 }, at: 3.33 },
              { color: { h: 181, s: 80, l: 30, a: 1 }, at: 5 },
              { color: { h: 241, s: 80, l: 30, a: 1 }, at: 6.67 },
              { color: { h: 301, s: 80, l: 30, a: 1 }, at: 8.33 },
              { color: { h: 1, s: 80, l: 30, a: 1 }, at: 10 },
            ],
          },
        ],
        mx: 30,
        my: 22,
        o0: 0.16,
        o1: 0.95,
      },
      {
        blend: 'hard-light',
        paints: [
          {
            kind: 'bands',
            angle: 124,
            stops: [
              { color: { h: 41, s: 70, l: 56, a: 0.8 }, at: 0 },
              { color: { h: 101, s: 70, l: 56, a: 0.8 }, at: 2.83 },
              { color: { h: 161, s: 70, l: 56, a: 0.8 }, at: 5.67 },
              { color: { h: 221, s: 70, l: 56, a: 0.8 }, at: 8.5 },
              { color: { h: 281, s: 70, l: 56, a: 0.8 }, at: 11.33 },
              { color: { h: 341, s: 70, l: 56, a: 0.8 }, at: 14.17 },
              { color: { h: 41, s: 70, l: 56, a: 0.8 }, at: 17 },
            ],
          },
        ],
        mx: 18,
        my: 14,
        o0: 0.05,
        o1: 0.3,
      },
    ],
    frame: [],
    edge: {
      blend: 'normal',
      paints: [
        {
          kind: 'bands',
          angle: 115,
          stops: [
            { color: '#c9ced8', at: 0 },
            { color: { h: 1, s: 85, l: 78, a: 1 }, at: 6 },
            { color: '#f4f6fb', at: 11 },
            { color: { h: 121, s: 85, l: 74, a: 1 }, at: 17 },
            { color: '#aab0bc', at: 22 },
            { color: { h: 241, s: 85, l: 78, a: 1 }, at: 28 },
            { color: '#c9ced8', at: 34 },
          ],
        },
      ],
      mx: -30,
      my: -22,
      o0: 0.85,
      o1: 1,
    },
    gold: false,
  };
  assert.deepEqual(recipe, expected);
});

test('every foil has an edge and only the gold foil is gold', () => {
  for (const foil of QUICK_CARD_FOILS) {
    const recipe = quickCardFoilRecipe(foil, 4242);
    assert.ok(recipe.edge.paints.length > 0, foil);
    assert.equal(recipe.edge.blend, 'normal');
    assert.equal(recipe.gold, foil === 'gold');
    assert.equal(recipe.frame.length > 0, foil === 'reverse');
    assert.equal(recipe.art.length === 0, foil === 'reverse');
  }
  assert.equal(quickCardFoilRecipe('reverse', 4242).edge.o0, 1);
  assert.deepEqual(quickCardFoilRecipe('gold', 4242).edge.paints[0], {
    kind: 'bands',
    angle: 120 + ((4242 >>> 9) % 30),
    stops: [
      { color: '#6e4c12', at: 0 },
      { color: '#f8e3a0', at: 8 },
      { color: '#b98a2e', at: 16 },
      { color: '#fff6d0', at: 22 },
      { color: '#8a6418', at: 30 },
    ],
  });
});

function starsOf(paints: readonly QuickCardPaint[]) {
  for (const paint of paints) if (paint.kind === 'stars') return paint.stars;
  return [];
}

test('star positions come from the seed', () => {
  assert.deepEqual(
    starsOf(quickCardFoilRecipe('cosmos', 1).art[0].paints).map(({ x, y, r }) => [x, y, r]),
    [
      [11, 10, 0.8],
      [10, 10, 1.1],
      [10, 10, 1.5],
      [10, 10, 2],
    ],
  );
  const a = starsOf(quickCardFoilRecipe('cosmos', 987654321).art[0].paints);
  assert.deepEqual(a, starsOf(quickCardFoilRecipe('cosmos', 987654321).art[0].paints));
  assert.notDeepEqual(a, starsOf(quickCardFoilRecipe('cosmos', 123456789).art[0].paints));
  for (const star of starsOf(quickCardFoilRecipe('gold', 31337).art[1].paints)) {
    assert.ok(star.x >= 10 && star.x < 90 && star.y >= 10 && star.y < 90);
  }
});

test('hues wrap into 0 to 359 whatever the seed adds to them', () => {
  const hues = (seed: number) => {
    const paint = quickCardFoilRecipe('rainbow', seed).art[1].paints[0];
    if (paint.kind !== 'bands') return [];
    return paint.stops.map((stop) => (typeof stop.color === 'string' ? -1 : stop.color.h));
  };
  assert.deepEqual(hues(350), [30, 90, 150, 210, 270, 330, 30]);
  assert.deepEqual(quickCardEnamel(-20, false).hi, { h: 340, s: 55, l: 34, a: 1 });
  assert.deepEqual(quickCardEnamel(725, false).lo, { h: 5, s: 62, l: 12, a: 1 });
  for (let seed = 0; seed < 720; seed += 7) {
    for (const hue of hues(seed)) assert.ok(hue >= 0 && hue < 360, `hue ${hue}`);
  }
});

test('enamel is fixed brown for gold and follows the hue otherwise', () => {
  assert.deepEqual(quickCardEnamel(10, true), { hi: '#6b4a14', lo: '#24170a' });
  assert.deepEqual(quickCardEnamel(200, false), { hi: { h: 200, s: 55, l: 34, a: 1 }, lo: { h: 200, s: 62, l: 12, a: 1 } });
});

test('glare and card back are layer data', () => {
  assert.deepEqual(
    QUICK_CARD_GLARE.map((layer) => layer.blend),
    ['overlay', 'screen'],
  );
  assert.deepEqual(
    QUICK_CARD_GLARE.map((layer) => layer.paints[0].kind),
    ['glow', 'glow'],
  );
  assert.equal(QUICK_CARD_BACK.art.length, 2);
  assert.equal(QUICK_CARD_BACK.sweep.paints[0].kind, 'linear');
  assert.equal(QUICK_CARD_BACK.edge.o0, 0.85);
});

test('the paper sound plays only for a card thrown at speed', () => {
  assert.ok(QUICK_CARD_PASS_MIN_SPEED < FLING_VELOCITY);
  assert.equal(quickCardPassAudible(0, 0), false);
  assert.equal(quickCardPassAudible(250, 100), false);
  assert.equal(quickCardPassAudible(QUICK_CARD_PASS_MIN_SPEED - 1, 0), false);
  assert.equal(quickCardPassAudible(QUICK_CARD_PASS_MIN_SPEED, 0), true);
  assert.equal(quickCardPassAudible(FLING_VELOCITY + 1, 0), true);
  assert.equal(quickCardPassAudible(0, 1400), true);
  assert.equal(quickCardPassAudible(-1400, 0), true);
  assert.equal(quickCardPassAudible(450, 450), true);
});
