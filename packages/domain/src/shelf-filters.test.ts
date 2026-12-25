import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placementMap } from './free-order';
import { EMPTY_SHELF_FILTERS, activeShelfFilters, filterShelf, libraryEntries, shelfFacets, SHELF_MIN_RATINGS, SHELF_ORDER_LABELS, shelfOrderOf, shelfOrders } from './shelf-filters';

const shelf = [
  { status: 'playing' as const, rating: 8, updated_at: '2026-12-01', game: { id: 'a', title: 'Pokémon Pokopia', release_year: 2026, genres: ['Simulação'], platform_ids: [508] } },
  { status: 'finished' as const, rating: 10, updated_at: '2026-11-01', game: { id: 'b', title: 'Chrono Trigger', release_year: 1995, genres: ['RPG'], platform_ids: [19, 6] } },
  { status: 'want' as const, rating: null, updated_at: '2026-12-02', game: { id: 'c', title: 'Alan Wake', release_year: null, genres: null, platform_ids: null } },
];
const ids = (filters: Partial<typeof EMPTY_SHELF_FILTERS>, favorites: string[] = []) =>
  filterShelf(shelf, { ...EMPTY_SHELF_FILTERS, ...filters }, new Set(favorites)).map(({ game }) => game.id);

test('without filters everything shows, most recently updated first', () => assert.deepEqual(ids({}), ['c', 'a', 'b']));

test('each filter narrows the shelf and they combine', () => {
  assert.deepEqual(ids({ status: 'finished' }), ['b']);
  assert.deepEqual(ids({ favorites: true }, ['a']), ['a']);
  assert.deepEqual(ids({ platformId: 6 }), ['b']);
  assert.deepEqual(ids({ genre: 'RPG', year: 2026 }), []);
  assert.deepEqual(ids({ minRating: 8, order: 'rating' }), ['b', 'a']);
  assert.deepEqual(ids({ text: 'pokemon' }), ['a']);
});

test('facets list only what the shelf has', () => {
  assert.deepEqual(shelfFacets(shelf), { genres: ['RPG', 'Simulação'], years: [2026, 1995], platformIds: [508, 19, 6] });
  assert.equal(activeShelfFilters({ ...EMPTY_SHELF_FILTERS, genre: 'RPG', year: 2026, status: 'want' }), 2);
});

test('a favourite without a status belongs to the library but to no status', () => {
  const playing = { game: { id: 'a', title: 'A' }, status: 'playing' as const, rating: 8, liked: false, updated_at: '2026-12-01' };
  const entries = libraryEntries([playing], [{ game: playing.game, created_at: '2026-01-01' }, { game: { id: 'b', title: 'B' }, created_at: '2026-01-02' }]);
  assert.deepEqual(entries.map(({ game, status }) => [game.id, status]), [['a', 'playing'], ['b', null]]);
  assert.deepEqual(filterShelf(entries, { ...EMPTY_SHELF_FILTERS, status: 'want' }, new Set()), []);
});

test('SHELF_MIN_RATINGS offers the web steps from best to lowest', () => {
  assert.deepEqual(SHELF_MIN_RATINGS, [10, 9, 8, 7, 6, 4, 2]);
});

test('status shelves offer and default to the free order; favourites and the whole library do not have it', () => {
  assert.deepEqual(shelfOrders('want'), ['free', 'recent', 'year', 'title', 'rating']);
  assert.deepEqual(shelfOrders(null), ['recent', 'year', 'title', 'rating']);
  assert.deepEqual(shelfOrders('want', true), ['recent', 'year', 'title', 'rating']);
  assert.equal(shelfOrderOf('want', false, null), 'free');
  assert.equal(shelfOrderOf('want', false, 'title'), 'title');
  assert.equal(shelfOrderOf(null, true, 'free'), 'recent');
  assert.equal(shelfOrderOf(null, false, 'nonsense'), 'recent');
  assert.equal(SHELF_ORDER_LABELS.recent, 'Adicionados por último');
});

test('the free order puts games without a place on top and the rest in the hand-made order', () => {
  const placements = placementMap([{ game_id: 'b', position: 1, placed_at: '2026-12-10' }, { game_id: 'a', position: 2, placed_at: '2026-12-10' }]);
  const want = shelf.map((entry) => ({ ...entry, status: 'want' as const }));
  const order = (filters: Partial<typeof EMPTY_SHELF_FILTERS>) => filterShelf(want, { ...EMPTY_SHELF_FILTERS, status: 'want', ...filters }, new Set(), placements).map(({ game }) => game.id);
  assert.deepEqual(order({ order: 'free' }), ['c', 'b', 'a']);
  assert.deepEqual(order({ order: 'recent' }), ['c', 'a', 'b'], 'switching away keeps the places untouched');
  assert.deepEqual(order({ order: 'free', text: 'a' }), ['c', 'b', 'a'].filter((id) => ['a', 'c'].includes(id)));
  assert.deepEqual(filterShelf(want, { ...EMPTY_SHELF_FILTERS, order: 'free' }, new Set(), placements).map(({ game }) => game.id), ['c', 'a', 'b'], 'outside a status shelf free falls back to recent');
});

test('favourites sort by when they were favourited, even the shelved ones', () => {
  const playing = { game: { id: 'a', title: 'A' }, status: 'playing' as const, rating: null, liked: false, updated_at: '2026-12-20' };
  const entries = libraryEntries([playing], [{ game: playing.game, created_at: '2026-01-01' }, { game: { id: 'b', title: 'B' }, created_at: '2026-06-01' }]);
  assert.deepEqual(filterShelf(entries, { ...EMPTY_SHELF_FILTERS, favorites: true }, new Set(['a', 'b'])).map(({ game }) => game.id), ['b', 'a']);
});
