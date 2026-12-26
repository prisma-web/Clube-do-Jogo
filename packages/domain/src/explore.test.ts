import assert from 'node:assert/strict';
import test from 'node:test';
import {
  announcedEntry,
  announcementMeta,
  everyoneSections,
  firstSentence,
  FRIEND_GROUP_SPREAD,
  friendMoments,
  friendPeriods,
  friendShelf,
  gameScene,
  homeHighlight,
  homePayload,
  friendSections,
  friendsEmptyState,
  HOME_PEOPLE,
  HOME_REVIEWS,
  HOME_SECTION_MINIMUM,
  isWorthShowing,
  peopleCount,
  personDetail,
  playingPeople,
  soonestMeeting,
  trendingFromCatalog,
  withFeatured,
  withoutThinSections,
  type CommunityList,
  type CommunityLog,
  type CommunityPerson,
  type ExploreHome,
  type PlayingNow,
} from './explore';
import type { ClubMeetingSummary } from './meetings';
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

test('the home travels with only what its screens show, and shows the same', () => {
  const full = (id: string, extra: Partial<Game> = {}): Game => ({
    ...game(id), image_url: `/${id}.webp`, release_date: '2027-01-15', description: `Sobre ${id}.`, trailer_url: 'https://video.test/a', genres: ['RPG'], platforms: ['PC'],
    screenshot_urls: [`/${id}.webp`, `/${id}-1.jpg`, `/${id}-2.jpg`], ...extra,
  });
  const announced = Array.from({ length: 4 }, (_, n) => ({ game: full(`n${n}`), announcement: { announced_at: '2026-12-10', source: 'wikidata-p6949' as const } }));
  const whole = withFeatured({ ...home(4), recent: [0, 1, 2, 3].map((n) => full(`r${n}`)), upcoming: [full('u0'), full('u1', { screenshot_urls: null }), full('u2'), full('u3')], announced }, []);
  const sent = homePayload(whole);
  const base = { title: 'r1', image_url: '/r1.webp', release_year: 2020, release_date: '2027-01-15' };
  assert.deepEqual(sent.recent[1], { id: 'r1', ...base });
  assert.deepEqual(sent.announced[0], { game: { id: 'n0', title: 'n0', image_url: '/n0.webp', release_year: 2020 }, announcement: announced[0].announcement });
  assert.deepEqual(sent.upcoming.map((item) => item.screenshot_urls), [['/u0-1.jpg'], [], ['/u2-1.jpg'], ['/u3-1.jpg']]);
  assert.deepEqual(sent.upcoming.map(gameScene), whole.upcoming.map(gameScene));
  assert.deepEqual(everyoneSections(sent, true), everyoneSections(whole, true));
  const [before, after] = [homeHighlight(whole).game!, homeHighlight(sent).game!];
  assert.deepEqual([after.id, gameScene(after), after.description], [before.id, gameScene(before), before.description]);
  assert.equal(homePayload({ ...whole, featured: null }).featured, null);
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

test('the friends feed shows playing, activity and new lists, or an empty state that depends on following', () => {
  const sections = friendSections({ playing: [playing('zelda', 'Ana')], activity: [log('r1')], lists: [list('l1')] });
  assert.deepEqual(sections.map(section => [section.key, section.kind === 'posts' ? '' : section.title]), [
    ['playing', 'Jogando'],
    ['activity', 'Notas e análises'],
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

const scene = (id: string): Game => ({ ...game(id), screenshot_urls: [`/${id}-scene.webp`] });

test('the featured game is the top trend in full, else the first recent or upcoming game with a scene', () => {
  const base = { ...home(HOME_SECTION_MINIMUM.recent), recent: [game('flat'), scene('wide')] };
  const top = { ...scene('g0'), genres: ['RPG'] };
  const featured = withFeatured(base, [top]);
  assert.equal(featured.featured, top);
  assert.deepEqual(featured.trending[0].genres, ['RPG']);
  assert.equal(featured.trending[1].genres, undefined);
  assert.equal(withFeatured(base, []).featured?.id, 'wide');
  assert.equal(withFeatured({ ...base, recent: [game('flat')], upcoming: [] }, []).featured, null);
});

test('the highlight ranks the trends after the featured game, or from the first when it is not trending', () => {
  const trending = trendingFromCatalog(games(8));
  const ranked = homeHighlight({ ...home(0), trending, featured: game('g0') });
  assert.equal(ranked.trending, true);
  assert.deepEqual(ranked.ranked.map(({ rank }) => rank), [2, 3, 4, 5, 6]);
  const apart = homeHighlight({ ...home(0), recent: [scene('wide')], trending });
  assert.deepEqual([apart.game?.id, apart.trending, apart.ranked[0].rank, apart.ranked.length], ['wide', false, 1, 5]);
});

test('a featured game is kept apart from the thin-section rule', () => {
  const featured = game('top');
  assert.equal(withoutThinSections({ ...home(0), featured }).featured, featured);
  assert.ok(!('featured' in withoutThinSections(home(0))));
});

test('the first sentence ends at a full stop before a capital, after a short opening', () => {
  assert.equal(firstSentence('Uma aventura no submundo grego com deuses e armas. Fuja do Hades.'), 'Uma aventura no submundo grego com deuses e armas.');
  assert.equal(firstSentence('Curto. Uma segunda frase longa o bastante para contar. Mais.'), 'Curto. Uma segunda frase longa o bastante para contar.');
  assert.equal(firstSentence('  sem   ponto final  '), 'sem ponto final');
  assert.equal(firstSentence(null), '');
});

const meeting = (id: string, starts_at: string | null, status: ClubMeetingSummary['status'] = 'scheduled') =>
  ({ id, status, starts_at, updated_at: '2026-12-01T00:00:00Z' }) as ClubMeetingSummary;

test('the soonest meeting is the earliest next meeting across clubs', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const clubs = [
    { clubId: 'a', meetings: [meeting('late', '2026-12-20T20:00:00Z')] },
    { clubId: 'b', meetings: [meeting('past', '2026-12-01T20:00:00Z'), meeting('soon', '2026-12-12T20:00:00Z')] },
    { clubId: 'c', meetings: [] },
  ];
  assert.deepEqual(soonestMeeting(clubs, now), { clubId: 'b', meeting: clubs[1].meetings[1] });
  assert.equal(soonestMeeting([{ clubId: 'c', meetings: [] }], now), null);
});

test('a grouped friend log spreads into a few moments and counts the rest on the last', () => {
  const items = Array.from({ length: 6 }, (_, n) => ({ ...log(`l${n}`), game: card(`game${n}`) }));
  const grouped: CommunityLog = { ...log('group'), group: { count: 6, items } };
  const moments = friendMoments([grouped, log('single')]);
  assert.equal(moments.length, FRIEND_GROUP_SPREAD + 1);
  assert.deepEqual(moments.map(({ more }) => more), [0, 0, 0, 2, 0]);
  assert.equal(moments[0].action, 'Ana terminou');
});

test('the friends shelf adds what friends are playing once per person and game', () => {
  const shelf = friendShelf({ activity: [log('a')], playing: [playing('zelda', 'Ana'), playing('hades', 'Bruno Lima')] });
  assert.deepEqual(shelf.map(({ game }) => game.id), ['zelda', 'zelda', 'hades']);
  assert.equal(shelf[2].action, 'Bruno começou a jogar');
  const same = friendShelf({ activity: [log('a'), log('b')], playing: [] });
  assert.equal(same.length, 1);
});

test('playing now lists each person once with the count of other games', () => {
  const anaZelda = playing('zelda', 'Ana');
  const people = playingPeople([anaZelda, { ...playing('hades', 'Ana'), user: anaZelda.user }, playing('celeste', 'Bia')]);
  assert.deepEqual(people.map(({ game, more }) => [game.id, more]), [['zelda', 1], ['celeste', 0]]);
});

test('friend moments fall into today and yesterday, this week and earlier, reviews apart', () => {
  const now = new Date('2026-12-10T15:00:00');
  const at = (id: string, created_at: string, review: string | null) => friendMoments([{ ...log(id), created_at, log: { ...log(id).log, review } }])[0];
  const periods = friendPeriods([at('a', '2026-12-09T10:00:00', 'boa'), at('b', '2026-12-06T10:00:00', null), at('c', '2026-11-01T10:00:00', null)], now);
  assert.deepEqual(periods.map(({ key, reviews, games }) => [key, reviews.length, games.length]), [['recent', 1, 0], ['week', 0, 1], ['earlier', 0, 1]]);
  assert.deepEqual(friendPeriods([], now), []);
});
