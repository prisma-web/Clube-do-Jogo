import assert from 'node:assert/strict';
import test from 'node:test';
import { GAME_STATUSES, type GameStatus } from './diary';
import { LIBRARY_SHELVES, libraryListCountLabel, libraryListHref, libraryListOf, libraryShelves, type LibraryList } from './library-shelves';

const entry = (id: string, status: GameStatus | null, updated_at = '2026-01-01') => ({ status, rating: null, updated_at, game: { id, title: id } });

test('shelves go from playing to the finished ones, with favourites before those', () => {
  assert.deepEqual(LIBRARY_SHELVES, ['playing', 'want', 'paused', 'abandoned', 'favorites', 'finished', 'completed']);
  for (const status of GAME_STATUSES) assert.ok(LIBRARY_SHELVES.includes(status), status);
});

test('empty shelves are left out and each shelf starts with the latest change', () => {
  const shelves = libraryShelves(
    [entry('a', 'finished'), entry('b', 'playing'), entry('c', 'playing', '2026-02-01'), entry('d', null)],
    new Set(['d', 'a']),
  );
  assert.deepEqual(
    shelves.map((shelf) => [shelf.list, shelf.entries.map(({ game }) => game.id)]),
    [['playing', ['c', 'b']], ['favorites', ['a', 'd']], ['finished', ['a']]],
  );
  assert.deepEqual(libraryShelves([], new Set()), []);
});

test('every list has an address that leads back to it', () => {
  const lists: LibraryList[] = ['all', ...LIBRARY_SHELVES];
  for (const list of lists) {
    const query = new URL(libraryListHref(list), 'https://x').searchParams;
    assert.equal(libraryListOf(Object.fromEntries(query)), list);
  }
  assert.equal(libraryListHref('playing'), '/biblioteca?lista=jogando');
});

test('old status and favourite links open the matching list', () => {
  assert.equal(libraryListOf({ status: 'want' }), 'want');
  assert.equal(libraryListOf({ favoritos: '1' }), 'favorites');
  assert.equal(libraryListOf({ lista: 'nada' }), null);
  assert.equal(libraryListOf({ status: 'favorites' }), null);
  assert.equal(libraryListOf({}), null);
});

test('a list is named with its count', () => {
  assert.equal(libraryListCountLabel('playing', 3), 'Jogando · 3');
  assert.equal(libraryListCountLabel('all', 12), 'Todos · 12');
});
