import assert from 'node:assert/strict';
import test from 'node:test';
import {
  announcedEntry,
  announcementMeta,
  everyoneSections,
  friendSections,
  friendsEmptyState,
  HOME_PEOPLE,
  HOME_REVIEWS,
  HOME_SECTION_MINIMUM,
  isWorthShowing,
  peopleCount,
  personDetail,
  playingEntries,
  trendingFromCatalog,
  withoutThinSections,
  type CommunityList,
  type CommunityLog,
  type CommunityPerson,
  type ExploreHome,
  type PlayingNow,
} from './explore';
import type { Game } from './types';

const game = (id: string): Game => ({ id, title: id, duration_hours: 1, average_rating: 80, image_url: '/a.webp', description: '', release_year: 2020 });
const games = (count: number) => Array.from({ length: count }, (_, n) => game(`g${n}`));

const home = (count: number): ExploreHome => ({
  posts: [],
  recent: games(count),
  upcoming: games(HOME_SECTION_MINIMUM.upcoming),
  announced: [],
  trending: trendingFromCatalog(games(count)),
  reviews: [],
  lists: [],
  people: [],
});

test('a section with too little to show comes empty, a full one comes whole', () => {
  const thin = withoutThinSections(home(HOME_SECTION_MINIMUM.recent - 1));
  assert.deepEqual([thin.recent, thin.trending], [[], []]);
  assert.equal(thin.upcoming.length, HOME_SECTION_MINIMUM.upcoming);
  const full = home(HOME_SECTION_MINIMUM.recent);
  assert.deepEqual(withoutThinSections(full), full);
});

test('catalog popularity becomes a trend without a people count', () => {
  assert.deepEqual(trendingFromCatalog([game('hades')]), [{ game: { id: 'hades', title: 'hades', image_url: '/a.webp', release_year: 2020 }, people: null }]);
});

test('the line under a name is the suggestion reason, else the bio, else the follow', () => {
  const person = { bio: 'Fã de RPG', follows_me: true };
  assert.equal(personDetail({ ...person, reason: { kind: 'follows_me' } }), 'Segue você');
  assert.equal(personDetail({ ...person, reason: { kind: 'club', name: 'Os Bons' } }), 'Do clube Os Bons');
  assert.equal(personDetail({ ...person, reason: { kind: 'followed_by', name: 'Ana', others: 0 } }), 'Seguido por Ana');
  assert.equal(personDetail({ ...person, reason: { kind: 'followed_by', name: 'Ana', others: 2 } }), 'Seguido por Ana e mais 2');
  assert.equal(personDetail({ ...person, reason: { kind: 'favorite', title: 'Hades' } }), 'Também gosta de Hades');
  assert.equal(personDetail({ ...person, reason: null }), 'Fã de RPG');
  assert.equal(personDetail({ bio: null, follows_me: true }), 'Segue você');
  assert.equal(personDetail({ bio: null, follows_me: false }), null);
});

const card = (id: string) => ({ id, title: id, image_url: null, release_year: 2024 });

const person = (id: string, name: string | null) => ({ id, name: name ?? '', avatar_url: null });

const log = (id: string): CommunityLog => ({
  kind: 'log',
  id,
  created_at: '2026-12-01T10:00:00Z',
  user: person('u1', 'Ana'),
  game: { id: 'zelda', title: 'Zelda', image_url: null, release_year: 2023 },
  log: {
    played_on: '2026-12-01', status_after: 'finished', rating: 4, liked: false, review: 'boa', spoiler: false, platform: null, replay: false,
    visibility: 'public', started_on: null, started_precision: 'day', ended_precision: 'day',
  },
});

const list = (id: string): CommunityList => ({
  kind: 'list',
  id,
  created_at: '2026-12-01T10:00:00Z',
  user: person('u1', 'Ana'),
  list: { id, title: 'Favoritos', description: null, ranked: false, visibility: 'public', item_count: 0, covers: [] },
});

const communityPerson = (id: string): CommunityPerson => ({
  ...person(id, id), avatar_crop: null, bio: null, is_self: false, follows_me: false, favorites: [], i_follow: false,
});

const playing = (gameId: string, name: string | null): PlayingNow => ({
  user: person(`u-${gameId}-${name}`, name),
  game: { id: gameId, title: gameId, image_url: null, release_year: 2024 },
  since: '2026-12-01',
});

test('the home feed lists its sections in order, skipping empty ones and capping reviews and people', () => {
  const dated: Game = { ...game('dated'), release_date: '2026-12-25' };
  const fullHome: ExploreHome = {
    posts: [{ id: 'p1', title: 'Novidade', summary: null, cover_url: null, link: null, published_at: null }],
    recent: [dated, game('undated')],
    trending: [{ game: card('hot'), people: 1 }, { game: card('cold'), people: null }, { game: card('busy'), people: 3 }],
    reviews: ['r1', 'r2', 'r3', 'r4', 'r5'].map(log),
    lists: [list('l1')],
    upcoming: games(4),
    announced: Array.from({ length: 4 }, (_, index) => ({ game: game(`n${index}`), announcement: { announced_at: '2026-12-10', source: 'wikidata-p6949' as const } })),
    people: Array.from({ length: 7 }, (_, index) => communityPerson(`p${index}`)),
  };
  const sections = everyoneSections(fullHome, true);
  assert.deepEqual(sections.map(section => section.key), ['posts', 'recent', 'announced', 'upcoming', 'trending', 'reviews', 'lists', 'people']);
  const recent = sections[1];
  assert.ok(recent.kind === 'games');
  assert.deepEqual([recent.title, recent.href], ['Lançamentos', '/jogos']);
  assert.deepEqual(recent.games.map(entry => entry.meta), ['25 de dez.', null]);
  const announced = sections[2];
  assert.ok(announced.kind === 'games');
  assert.deepEqual([announced.title, announced.href], ['Anúncios', '/jogos?ordem=announced']);
  const upcoming = sections[3];
  assert.ok(upcoming.kind === 'games');
  assert.equal(upcoming.title, 'Vêm aí');
  const trending = sections[4];
  assert.ok(trending.kind === 'games');
  assert.equal(trending.href, null);
  assert.deepEqual(trending.games.map(entry => entry.meta), ['1 pessoa', null, '3 pessoas']);
  const reviews = sections[5];
  assert.ok(reviews.kind === 'logs');
  assert.equal(reviews.items.length, HOME_REVIEWS);
  const people = sections[7];
  assert.ok(people.kind === 'people');
  assert.equal(people.people.length, HOME_PEOPLE);
  assert.equal(people.href, '/jogos?em=pessoas');
  assert.deepEqual(everyoneSections(fullHome, false).map(section => section.key), ['posts', 'recent', 'announced', 'upcoming', 'trending', 'reviews', 'lists'],
    'people to follow only for a signed-in member');
  assert.deepEqual(everyoneSections({ ...fullHome, posts: [], recent: [], upcoming: [], announced: [], trending: [], reviews: [], lists: [], people: [] }, true), []);
});

test('friends playing the same game share one cover with their first names', () => {
  const entries = playingEntries([playing('zelda', 'Ana Souza'), playing('mario', null), playing('zelda', 'Bruno')]);
  assert.deepEqual(entries.map(entry => [entry.key, entry.meta]), [['zelda', 'Ana, Bruno'], ['mario', 'Alguém']]);
});

test('the friends feed shows playing, activity and new lists, or an empty state that depends on following', () => {
  const sections = friendSections({ playing: [playing('zelda', 'Ana')], activity: [log('r1')], lists: [list('l1')] });
  assert.deepEqual(sections.map(section => [section.key, section.kind === 'posts' ? '' : section.title]), [
    ['playing', 'Jogando'],
    ['activity', 'Notas e resenhas'],
    ['lists', 'Listas novas'],
  ]);
  assert.deepEqual(friendSections({ playing: [], activity: [], lists: [] }), []);
  assert.equal(friendsEmptyState(true).title, 'Nada novo por enquanto');
  assert.equal(friendsEmptyState(false).title, 'Siga pessoas para ver o que elas jogam');
  assert.equal(friendsEmptyState(false).href, '/jogos?em=pessoas');
  assert.equal(peopleCount(0), '0 pessoas');
});

test('an announcement shelf entry carries only how long ago it was announced', () => {
  const now = '2026-12-15';
  const entry = (announced_at: string) => announcedEntry({ game: game('a'), announcement: { announced_at, source: 'wikidata-p6949' } }, now);
  assert.equal(entry('2026-12-10').key, 'a');
  assert.equal(entry('2026-12-10').meta, 'há 5 dias');
  assert.equal(entry('2026-11').meta, 'em nov.');
});

test('a thin announced shelf stays off the home', () => {
  assert.equal(HOME_SECTION_MINIMUM.announced, 4);
  assert.ok(!isWorthShowing('announced', [1, 2, 3]));
  assert.ok(isWorthShowing('announced', [1, 2, 3, 4]));
});

test('an announcement says one short fact: how long ago it was announced', () => {
  const ago = (announced_at: string) => announcementMeta(announced_at, '2026-12-15');
  assert.equal(ago('2026-12-15'), 'hoje');
  assert.equal(ago('2026-12-14'), 'ontem');
  assert.equal(ago('2026-12-13'), 'há 2 dias');
  assert.equal(ago('2026-12-09'), 'há 6 dias');
  assert.equal(ago('2026-12-08'), 'há 1 semana', '7 days is a week');
  assert.equal(ago('2026-12-01'), 'há 2 semanas');
  assert.equal(ago('2026-11-17'), 'há 4 semanas', '28 days');
  assert.equal(ago('2026-11-16'), 'há 4 semanas', '29 days');
  assert.equal(ago('2026-11-15'), 'há 1 mês', '30 days turns into months');
  assert.equal(ago('2026-09-16'), 'há 3 meses');
  assert.equal(ago('2025-12-16'), 'há 12 meses', '364 days');
  assert.equal(ago('2025-12-15'), 'há 1 ano');
  assert.equal(ago('2023-12-15'), 'há 3 anos');
});

test('a month-precision announcement says the month, and bad dates say nothing', () => {
  assert.equal(announcementMeta('2026-11', '2026-12-15'), 'em nov.');
  assert.equal(announcementMeta('2026-05', '2026-12-15'), 'em mai.');
  assert.equal(announcementMeta('2026-12-16', '2026-12-15'), null, 'a future day is bad data');
  assert.equal(announcementMeta('2026', '2026-12-15'), null);
  assert.equal(announcementMeta('2026-13', '2026-12-15'), null);
  assert.equal(announcementMeta('not a date', '2026-12-15'), null);
  assert.equal(announcementMeta('', '2026-12-15'), null);
  assert.equal(announcementMeta('2026-12-10', new Date('2026-12-15T15:00:00Z')), 'há 5 dias');
});
