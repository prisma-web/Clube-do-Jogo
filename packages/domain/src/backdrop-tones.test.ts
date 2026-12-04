import assert from 'node:assert/strict';
import test from 'node:test';
import { backdropLeans } from './backdrop-layout';
import { automaticCover, BACKDROP_TONES, DEFAULT_BACKDROP_INTENSITY, DEFAULT_BACKDROP_TONE, backdropIntensity, backdropToneTints, DEFAULT_FRAMING, FRAMING_ZOOM_MAX, backdropFraming, backdropTone, profileCoverFollowsFavorites, profileCoverGames, profileCoverTone, framingToStore, hasProfileCover, type SavedCover } from './backdrop-tones';

test('the palette keys are unique and fit the database check', () => {
  const keys = BACKDROP_TONES.map((tone) => tone.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) assert.match(key, /^[a-z][a-z0-9-]{0,23}$/);
  assert.ok(BACKDROP_TONES.length >= 16);
  assert.equal(BACKDROP_TONES[0].key, DEFAULT_BACKDROP_TONE);
});

test('a missing or retired key falls back to the app accent', () => {
  assert.equal(backdropTone(null).key, 'accent');
  assert.equal(backdropTone('ultraviolet').key, 'accent');
  assert.equal(backdropTone('wine').label, 'Vinho');
});

const NO_COVER: SavedCover = { gameIds: null, tone: null, framing: null, intensity: null, cuts: null };

test('someone who never made a cover gets the neutral one, without games', () => {
  const [a, b] = ['a', 'b'].map((id) => ({ id }));
  for (const saved of [undefined, null, NO_COVER]) {
    assert.equal(hasProfileCover(saved), false);
    assert.equal(profileCoverTone(saved).key, DEFAULT_BACKDROP_TONE);
    assert.deepEqual(profileCoverGames(saved, [a, b], [a, b]), []);
    assert.equal(profileCoverFollowsFavorites(saved), false);
  }
  assert.equal(backdropToneTints(profileCoverTone(null)), false);
});

test('a saved cover keeps its games in order, and its colour', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  const games = (gameIds: string[], known: Array<{ id: string }>, automatic: Array<{ id: string }>) => profileCoverGames({ ...NO_COVER, gameIds }, known, automatic);
  assert.deepEqual(games(['c', 'a'], [a, b, c, d], [a, b]), [c, a]);
  assert.deepEqual(games(['gone', 'b'], [a, b, c], [a]), [b], 'no longer readable: skipped');
  assert.deepEqual(games(['gone'], [a, b], [a, b]), [a, b], 'nothing left: the favorites');
  assert.deepEqual(games([], [a, b], [a, b]), [], 'a cover saved without games stays without games');
  assert.equal(profileCoverTone({ ...NO_COVER, gameIds: ['a'] }).key, 'accent', 'covers saved before the neutral colour keep the app colour');
  assert.equal(profileCoverTone({ ...NO_COVER, gameIds: ['a'], tone: 'wine' }).key, 'wine');
});

test('a cover saved without a game choice keeps following the favorites', () => {
  const a = { id: 'a' };
  for (const part of [{ tone: 'wine' }, { intensity: 40 }, { framing: {} }, { cuts: [10] }]) {
    assert.deepEqual(profileCoverGames({ ...NO_COVER, ...part }, [], [a]), [a]);
    assert.equal(profileCoverFollowsFavorites({ ...NO_COVER, ...part }), true);
  }
});

test('the automatic cover is the first five visible favorites, or games from the library', () => {
  const game = (id: string) => ({ id, image_url: `https://x/${id}.webp` });
  const favorite = (id: string, hidden = false) => ({ game: game(id), position: null, hidden });
  const ids = (games: Array<{ id: string }>) => games.map(({ id }) => id).join('');
  const library = ['x', 'a', 'x', 'y'].map(game);
  assert.equal(ids(automaticCover([...'abcdefg'].map((id) => favorite(id, id === 'b')), library)), 'acdef');
  assert.equal(ids(automaticCover([{ ...favorite('n'), game: { id: 'n', image_url: ' ' } }, favorite('a')])), 'a', 'a game without a picture leaves its place');
  assert.equal(ids(automaticCover([favorite('a', true)], library)), 'xy', 'a hidden favorite does not come back through the library');
  assert.deepEqual(automaticCover([], []), []);
});

test('framing: stored values are clamped, missing or broken ones fall back to the automatic framing', () => {
  assert.deepEqual(backdropFraming(null, 'a'), DEFAULT_FRAMING);
  assert.deepEqual(backdropFraming({ a: { x: 2, y: -1, zoom: 9 } }, 'a'), { x: 1, y: 0, zoom: FRAMING_ZOOM_MAX });
  assert.deepEqual(backdropFraming({ a: { x: 'left' } }, 'a'), DEFAULT_FRAMING);
  assert.deepEqual(backdropFraming({ a: 3 }, 'a'), DEFAULT_FRAMING);
});

test('framing: only games on the backdrop that moved away from the automatic framing are stored', () => {
  const framing = { a: { x: 0.12345, y: 0.3, zoom: 1.5 }, b: DEFAULT_FRAMING, gone: { x: 0, y: 0, zoom: 2 } };
  assert.deepEqual(framingToStore(framing, ['a', 'b']), { a: { x: 0.123, y: 0.3, zoom: 1.5 } });
  assert.equal(framingToStore({ b: DEFAULT_FRAMING }, ['b']), null);
});

test('intensity: 0 to 100, the default when missing', () => {
  assert.equal(backdropIntensity(null), DEFAULT_BACKDROP_INTENSITY);
  assert.equal(backdropIntensity(Number.NaN), DEFAULT_BACKDROP_INTENSITY);
  assert.equal(backdropIntensity(140), 100);
  assert.equal(backdropIntensity(-3), 0);
  assert.equal(backdropIntensity(41.6), 42);
});

test('tint: the app colour and every coloured tone tint the covers, graphite stays grey', () => {
  assert.equal(backdropToneTints(backdropTone('accent')), true);
  assert.equal(backdropToneTints(backdropTone('wine')), true);
  assert.equal(backdropToneTints(backdropTone('graphite')), false);
});

test('cuts: one lean per boundary, alternating sides, same for the same seed', () => {
  const leans = backdropLeans(5, 'user-1');
  assert.equal(leans.length, 4);
  assert.deepEqual(backdropLeans(5, 'user-1'), leans);
  for (const lean of leans) assert.ok(Math.abs(lean) >= 0.45 && Math.abs(lean) <= 1.55);
  for (let index = 1; index < leans.length; index += 1) assert.equal(Math.sign(leans[index]), -Math.sign(leans[index - 1]));
  assert.deepEqual(backdropLeans(1, 'user-1'), []);
  assert.deepEqual(backdropLeans(0, 'user-1'), []);
});
