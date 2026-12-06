import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gameCardWidth, gameColumns, parseGameView } from '../../apps/mobile/src/components/game-grid-core';
import { parseProfileSection, publicLists } from '../../apps/mobile/src/features/profile/profile-sections';

test('a phone shows two game cards per row and a tablet shows at least three', () => {
  for (const width of [320, 360, 390, 430]) assert.equal(gameColumns(width), 2, `${width}`);
  assert.equal(gameColumns(640), 3);
  assert.equal(gameColumns(1000), 5);
});

test('the cards of a row and their gaps never pass the available width', () => {
  for (const width of [319, 360, 391, 640, 1000]) {
    const columns = gameColumns(width);
    assert.ok(gameCardWidth(width, 12) * columns + 12 * (columns - 1) <= width, `${width}`);
  }
});

test('the stored view falls back to the grid', () => {
  assert.equal(parseGameView('"list"'), 'list');
  assert.equal(parseGameView('"grid"'), 'grid');
  assert.equal(parseGameView('"other"'), 'grid');
});

test('an unknown profile section opens the latest games', () => {
  assert.equal(parseProfileSection('resenhas'), 'resenhas');
  assert.equal(parseProfileSection(undefined), 'jogos');
  assert.equal(parseProfileSection(['listas']), 'jogos');
});

test('a profile shows only public lists', () => {
  const lists = [{ visibility: 'public' }, { visibility: 'followers' }, { visibility: 'private' }] as const;
  assert.deepEqual(publicLists(lists), [{ visibility: 'public' }]);
  assert.deepEqual(publicLists(undefined), []);
});
