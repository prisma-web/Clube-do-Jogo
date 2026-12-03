import assert from 'node:assert/strict';
import test from 'node:test';
import { backdropLeans } from './backdrop-layout';
import { automaticCover, BACKDROP_TONES, DEFAULT_BACKDROP_INTENSITY, DEFAULT_BACKDROP_TONE, backdropIntensity, backdropToneTints, DEFAULT_FRAMING, FRAMING_ZOOM_MAX, backdropFraming, backdropGames, backdropTone, framingToStore } from './backdrop-tones';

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

test('the backdrop shows the chosen games in order, or the automatic cover', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  assert.deepEqual(backdropGames(['c', 'a'], [a, b, c, d], [a, b]), [c, a]);
  assert.deepEqual(backdropGames(['gone', 'b'], [a, b, c], [a]), [b], 'no longer readable: skipped');
  assert.deepEqual(backdropGames(['gone'], [a, b], [a, b]), [a, b], 'nothing left: the automatic cover');
  assert.deepEqual(backdropGames(null, [a, b], [b]), [b]);
});

test('the automatic cover is the first five visible favorites, or games from the library', () => {
  const game = (id: string) => ({ id, image_url: `https://x/${id}.webp` });
  const favorite = (id: string, hidden = false) => ({ game: game(id), position: null as number | null, created_at: '2026-11-01T00:00:00+00:00', hidden });
  const ids = (games: Array<{ id: string }>) => games.map(({ id }) => id).join('');
  const library = ['x', 'a', 'x', 'y'].map(game);
  assert.equal(ids(automaticCover([...'abcdefg'].map((id) => favorite(id, id === 'b')), library)), 'acdef');
  assert.equal(ids(automaticCover([{ ...favorite('n'), game: { id: 'n', image_url: ' ' } }, favorite('a')])), 'a', 'a game without a picture leaves its place');
  assert.equal(ids(automaticCover([favorite('a', true)], library)), 'xy', 'a hidden favorite does not come back through the library');
  assert.deepEqual(automaticCover([], []), []);
  const highlighted = [{ ...favorite('a'), position: 1 }, { ...favorite('b'), position: 2 }, favorite('c'), favorite('d')];
  assert.equal(ids(automaticCover(highlighted)), 'ab', 'a cover made of highlights keeps its games');
  assert.equal(ids(automaticCover([...highlighted, { ...favorite('e'), created_at: '2026-12-05T00:00:00+00:00' }])), 'abe', 'a new favorite still joins it');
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
