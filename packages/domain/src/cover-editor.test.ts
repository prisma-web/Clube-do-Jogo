import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_BACKDROP_INTENSITY, DEFAULT_FRAMING, backdropTone } from './backdrop-tones';
import { coverStyle } from './cover-style';
import { COVER_GAMES_MAX, backdropSwatchColor, coverAdd, coverColorTitle, coverCutLabel, coverEditorLabels, coverStageHint, coverToSave, coverZoomPercent } from './cover-editor';

const game = (id: string) => ({ id, title: `Jogo ${id}`, image_url: `https://img/${id}.jpg` });

test('the saved cover keeps only what differs from the defaults', () => {
  const games = [game('a'), game('b')];
  const style = { whole: { color: 'red', intensity: DEFAULT_BACKDROP_INTENSITY, contrast: 50 }, items: {} };
  const saved = coverToSave({ games, style, framing: { a: DEFAULT_FRAMING, b: { x: 0.25, y: 0.5, zoom: 1.5 }, gone: { x: 0, y: 0, zoom: 2 } }, cuts: [40] });
  assert.deepEqual(saved, { gameIds: ['a', 'b'], games, tone: 'red', intensity: null, framing: { b: { x: 0.25, y: 0.5, zoom: 1.5 } }, cuts: [40] });
});

test('an empty cover drops its cuts and keeps a chosen intensity', () => {
  const style = coverStyle({ gameIds: [], tone: 'accent', intensity: 40, framing: null, cuts: null });
  const saved = coverToSave({ games: [], style, framing: {}, cuts: [10] });
  assert.deepEqual(saved, { gameIds: [], games: [], tone: 'accent', intensity: 40, framing: null, cuts: null });
});

test('a cover takes at most five games and never the same game twice', () => {
  let games = [game('a')];
  games = coverAdd(games, game('a'));
  assert.equal(games.length, 1);
  for (const id of ['b', 'c', 'd', 'e', 'f']) games = coverAdd(games, game(id));
  assert.deepEqual(games.map((item) => item.id), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(COVER_GAMES_MAX, 5);
  assert.match(coverEditorLabels.full, /até 5 jogos/);
});

test('the editor copy names the colour, the cut, the zoom and what dragging does', () => {
  assert.equal(coverColorTitle(backdropTone('red')), 'Cor · Vermelho');
  assert.equal(coverCutLabel(0), 'Inclinação do corte 1');
  assert.equal(coverZoomPercent(1.149), '115%');
  assert.equal(coverStageHint(0), null);
  assert.equal(coverStageHint(1), 'Arraste o jogo para enquadrar.');
  assert.equal(coverStageHint(3), 'Arraste um jogo para enquadrar e um ponto para inclinar o corte.');
});

test('swatches show the tone a little deeper, and the app colour as the accent', () => {
  assert.equal(backdropSwatchColor(backdropTone('red'), '#123456'), 'hsl(0, 70%, 46%)');
  assert.equal(backdropSwatchColor(backdropTone('accent'), '#123456'), '#123456');
  assert.equal(backdropSwatchColor(backdropTone('navy'), '#123456'), 'hsl(225, 55%, 36%)');
});
