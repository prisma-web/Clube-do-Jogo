import assert from 'node:assert/strict';
import test from 'node:test';
import {
  gameGenreFilter,
  knownFilterValue,
  SEARCH_GAME_ORDERS,
  SEARCH_GENRES,
  SEARCH_KINDS,
  SEARCH_LIST_ORDERS,
  SEARCH_YEARS,
  searchLink,
  searchYearOptions,
  similarGames,
  type FilterOption,
} from './catalog-taxonomy';
import { homeSectionLinks } from './explore';

function assertWellFormed(options: readonly FilterOption[]) {
  assert.ok(options.length > 0);
  assert.equal(new Set(options.map(option => option.value)).size, options.length);
  assert.ok(options.every(option => option.value !== '' && option.label.trim() !== ''));
}

test('filter tables have unique values and non-empty labels', () => {
  assertWellFormed(SEARCH_GENRES);
  assertWellFormed(SEARCH_YEARS);
  assertWellFormed(SEARCH_GAME_ORDERS);
  assertWellFormed(SEARCH_LIST_ORDERS);
  assert.equal(new Set(SEARCH_KINDS).size, SEARCH_KINDS.length);
});

test('genres keep their order and IGDB ids', () => {
  assert.deepEqual(SEARCH_GENRES.map(genre => [genre.value, genre.label]), [
    ['12', 'RPG'], ['31', 'Aventura'], ['32', 'Indie'], ['8', 'Plataforma'], ['9', 'Puzzle'], ['15', 'Estratégia'], ['5', 'Tiro'],
  ]);
});

test('years run from two years ahead down to 1980', () => {
  const years = searchYearOptions(new Date('2026-12-10T12:00:00Z'));
  assert.equal(years[0].value, '2028');
  assert.equal(years[years.length - 1].value, '1980');
  assert.equal(years.length, 2028 - 1980 + 1);
  assert.ok(years.every(year => year.label === year.value));
  assert.equal(searchYearOptions(new Date('2027-01-01T12:00:00Z'))[0].value, '2029');
});

test('game and list orders', () => {
  assert.deepEqual(SEARCH_GAME_ORDERS.map(order => order.value), ['recent', 'rated', 'anticipated', 'announced']);
  assert.deepEqual(SEARCH_LIST_ORDERS.map(order => [order.value, order.label]), [['recent', 'Mais recentes'], ['size', 'Mais jogos']]);
  assert.deepEqual([...SEARCH_KINDS], ['jogos', 'tudo', 'listas', 'pessoas']);
});

test('knownFilterValue keeps listed values and blanks everything else', () => {
  assert.equal(knownFilterValue(SEARCH_GENRES, '12'), '12');
  assert.equal(knownFilterValue(SEARCH_GENRES, '999'), '');
  assert.equal(knownFilterValue(SEARCH_GENRES, ''), '');
  assert.equal(knownFilterValue(SEARCH_GENRES, null), '');
  assert.equal(knownFilterValue(SEARCH_YEARS, '1980'), '1980');
  assert.equal(knownFilterValue(SEARCH_YEARS, '1979'), '');
});

test('gameGenreFilter picks the most telling genre of a game, as a search filter', () => {
  const label = (genres: string[] | null | undefined) => SEARCH_GENRES.find(({ value }) => value === gameGenreFilter(genres))?.label;
  assert.equal(label(['Role-playing (RPG)']), 'RPG');
  assert.equal(label(['Adventure', 'Puzzle']), 'Puzzle', 'a broad genre gives way');
  assert.equal(label(['Indie', 'Adventure']), 'Indie', 'and is used when there is nothing else');
  for (const none of [null, undefined, [], ['genre nobody knows']]) assert.equal(gameGenreFilter(none), '');
});

test('similarGames leaves the game out and puts the ones that share more genres first', () => {
  const game = { id: 'me', genres: ['Platform', 'Puzzle'] };
  const candidates = [
    { id: 'one', genres: ['Puzzle'] },
    { id: 'me', genres: ['Platform', 'Puzzle'] },
    { id: 'both', genres: ['Puzzle', 'Platform'] },
    { id: 'two', genres: ['Platform'] },
  ];
  assert.deepEqual(similarGames(game, candidates, 3).map(({ id }) => id), ['both', 'one', 'two']);
  assert.deepEqual(similarGames(game, candidates, 1).map(({ id }) => id), ['both']);
});

const linkOf = (href: string) => {
  const params = new URL(href, 'https://clube.test').searchParams;
  return searchLink({ em: params.get('em'), ordem: params.get('ordem') });
};

test('every home section link opens its tab with its order selected', () => {
  assert.deepEqual(linkOf(homeSectionLinks.announced), { kind: 'jogos', ordem: 'announced' });
  assert.deepEqual(linkOf(homeSectionLinks.upcoming), { kind: 'jogos', ordem: 'anticipated' });
  assert.deepEqual(linkOf(homeSectionLinks.lists), { kind: 'listas', ordem: '' });
  assert.deepEqual(linkOf(homeSectionLinks.people), { kind: 'pessoas', ordem: '' });
  assert.deepEqual(linkOf(homeSectionLinks.recent), { kind: 'jogos', ordem: '' });
  for (const link of Object.values(homeSectionLinks)) {
    const { kind, ordem } = linkOf(link);
    const order = [...SEARCH_GAME_ORDERS, ...SEARCH_LIST_ORDERS].find(option => option.value === ordem);
    assert.ok(ordem === '' || (kind !== 'pessoas' && order), link);
  }
});

test('a search link keeps only the orders its tab has', () => {
  assert.deepEqual(searchLink({}), { kind: 'jogos', ordem: '' });
  assert.deepEqual(searchLink({ em: 'jogos', ordem: 'recent' }), { kind: 'jogos', ordem: '' });
  assert.deepEqual(searchLink({ em: 'jogos', ordem: 'rated' }), { kind: 'jogos', ordem: 'rated' });
  assert.deepEqual(searchLink({ em: 'jogos', ordem: 'size' }), { kind: 'jogos', ordem: '' });
  assert.deepEqual(searchLink({ em: 'listas', ordem: 'size' }), { kind: 'listas', ordem: 'size' });
  assert.deepEqual(searchLink({ em: 'listas', ordem: 'announced' }), { kind: 'listas', ordem: '' });
  assert.deepEqual(searchLink({ em: 'tudo', ordem: 'announced' }), { kind: 'tudo', ordem: '' });
  assert.deepEqual(searchLink({ em: 'nada', ordem: 'nada' }), { kind: 'jogos', ordem: '' });
});
