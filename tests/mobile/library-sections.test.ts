import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIBRARY_SECTIONS, chipScrollOffset, librarySections } from '../../apps/mobile/src/features/library/library-sections-core';

test('the library opens on all games, then each status, then favourites', () => {
  assert.equal(LIBRARY_SECTIONS[0], 'all');
  assert.equal(LIBRARY_SECTIONS.at(-1), 'favorites');
});

test('a favourite without a status is in all games and favourites only', () => {
  const entries = [
    { game: { id: 'a' }, status: 'playing' as const },
    { game: { id: 'b' }, status: null },
  ];
  const sections = librarySections(entries, new Set(['b']));
  const ids = (section: (typeof LIBRARY_SECTIONS)[number]) => sections[section].map(({ game }) => game.id);
  assert.deepEqual(ids('all'), ['a', 'b']);
  assert.deepEqual(ids('playing'), ['a']);
  assert.deepEqual(ids('want'), []);
  assert.deepEqual(ids('favorites'), ['b']);
});

test('the selected chip is centred without scrolling before the start', () => {
  assert.equal(chipScrollOffset({ x: 16, width: 80 }, 360), 0);
  assert.equal(chipScrollOffset({ x: 400, width: 100 }, 360), 270);
});
