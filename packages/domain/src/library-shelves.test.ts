import assert from 'node:assert/strict';
import test from 'node:test';
import { GAME_STATUSES, type GameStatus } from './diary';
import { placementMap } from './free-order';
import { LIBRARY_SHELVES, libraryListCountLabel, libraryListHref, libraryListOf, libraryShelves, shelfArrangement, type LibraryList } from './library-shelves';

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

test('each shelf preview follows the order chosen for that shelf', () => {
  const entries = [entry('a', 'playing', '2026-01-01'), entry('b', 'playing', '2026-02-01'), entry('c', 'want')];
  const placements = placementMap([{ game_id: 'a', position: 1, placed_at: '2026-03-01' }, { game_id: 'b', position: 2, placed_at: '2026-03-01' }]);
  const shelves = libraryShelves(entries, new Set(), (list) => (list === 'playing' ? shelfArrangement(list, 'free', placements) : shelfArrangement(list, 'title')));
  assert.deepEqual(shelves.map((shelf) => [shelf.list, shelf.entries.map(({ game }) => game.id)]), [['playing', ['a', 'b']], ['want', ['c']]]);
  assert.deepEqual(shelfArrangement('favorites', 'free').order, 'recent');
  assert.deepEqual(shelfArrangement('want', undefined).order, 'free');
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
