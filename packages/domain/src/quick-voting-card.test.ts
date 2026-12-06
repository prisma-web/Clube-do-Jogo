import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  QUICK_CARD_FOILS,
  quickCardGenreHue,
  quickCardLayout,
  quickCardSeed,
  quickCardStyle,
  quickCardTitle,
  quickDeckEntranceCards,
} from './quick-voting-card';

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
