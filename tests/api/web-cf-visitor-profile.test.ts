import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { visitorLabels } from '@clube-do-jogo/domain';
import { openWebRoutes } from '../fixtures/web-routes';

mock.method(console, 'error', () => undefined);
const web = await openWebRoutes('cloudflare');
const { DataClient } = await import('@clube-do-jogo/data');
const { createQueryClient, prefetchPerson, publicProfileQuery } = await import('@clube-do-jogo/client');
const { readVisitorProfile } = await import('../../packages/client/src/visitor-profile');

const id = (kind: number, n: number) => `${String(kind).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CLUB = 'c0000000-0000-4000-8000-000000000001';
const [OPEN, LOCKED, DELETED, LOCKED_FOLLOWER, FOLLOWER, HALF_LOCKED] = [1, 2, 3, 4, 5, 6].map((n) => id(2, n));
const SECRET = /Segredo|c0000000/;

const game = (n: number, club: string | null = null) => ({ id: id(1, n), title: club ? `Segredo do clube ${n}` : `Jogo ${n}`, image_url: null, release_year: 2020, platforms: [], genres: [], platform_ids: [], custom_club_id: club });
type Row = Record<string, unknown> & { game?: ReturnType<typeof game> };
const log = (n: number, extra: Row = {}): Row => ({
  id: id(4, n), user_id: OPEN, game_id: id(1, n), game: game(n), played_on: '2026-12-01', status_after: 'finished', rating: 8, liked: true, review: `Resenha ${n}`, spoiler: false, visibility: 'public', created_at: '2026-12-01T00:00:00Z', ...extra,
});
const favorite = (n: number, extra: Row = {}): Row => ({ id: id(5, n), user_id: OPEN, game_id: id(1, n), game: game(n), position: n, hidden: false, created_at: '2026-12-01T00:00:00Z', ...extra });
const list = (n: number, extra: Row = {}): Row => ({
  id: id(3, n), owner_id: OPEN, title: `Lista ${n}`, description: null, ranked: false, visibility: 'public', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', items: [{ position: 1, game: game(1) }], ...extra,
});

let logs: Row[];
let favorites: Row[];
let lists: Row[];
let cover: Record<string, unknown>;

const field = (row: Row, path: string): unknown => path.split('.').reduce<unknown>((value, key) => (value as Row | undefined)?.[key], row);
const matching = (rows: Row[]) => (filters: URLSearchParams) =>
  rows.filter((row) =>
    [...filters].every(([path, rule]) => {
      if (['select', 'order', 'limit', 'offset'].includes(path)) return true;
      const value = field(row, path);
      if (rule.startsWith('eq.')) return String(value) === rule.slice(3);
      if (rule === 'is.null') return value === null;
      if (rule === 'not.is.null') return value !== null;
      if (rule.startsWith('in.(')) return rule.slice(4, -1).split(',').includes(String(value));
      throw new Error(`filter ${path}=${rule}`);
    }),
  );

web.state.tables = {
  game_logs: (filters) => matching(logs)(filters),
  favorite_games: (filters) => matching(favorites)(filters),
  game_lists: (filters) => matching(lists)(filters),
  games: (filters) => matching([game(1), game(2), game(9, CLUB)] as unknown as Row[])(filters),
};
const personRow = (who: string, name: string, profile_locked = false) => ({ id: who, name, avatar_url: null, avatar_crop: null, bio: `Bio de ${name}`, is_self: false, i_follow: false, profile_locked, follow_requested: false });
web.state.rpcs = {
  public_profile: ({ target_user }) => {
    if (![OPEN, LOCKED, HALF_LOCKED].includes(target_user as string)) return null;
    const open = target_user === OPEN;
    return {
      id: target_user, name: open ? 'Paula' : 'Segredo', avatar_url: null, avatar_crop: null, bio: open ? 'Oi' : 'Segredo', created_at: '2026-01-01T00:00:00Z', backdrop_game_ids: null, backdrop_tone: null, backdrop_framing: null, backdrop_intensity: null,
      can_view: target_user !== LOCKED, profile_locked: !open, follow_requested: false, ...(open && cover),
    };
  },
  follow_counts: () => ({ followers: 2, following: 0 }),
  profile_follows: () => ({ people: [personRow(FOLLOWER, 'Caio'), personRow(LOCKED_FOLLOWER, 'Segredo', true)], total: 2, hidden: 0 }),
};

const ask = (route: string, profileId: string, query?: string, as: 'visitor' | 'member' = 'visitor') => web.call({ route, params: { id: profileId }, query, as, status: 200 });
const ROUTES = [
  ['api/profiles/[id]', undefined],
  ['api/profiles/[id]/diary', 'offset=0'],
  ['api/profiles/[id]/people', 'direction=followers'],
] as const;
const visitor = new DataClient({
  clubId: null,
  api: {
    request: async (path: string) => {
      const [, profileId, leaf, query] = /^\/api\/profiles\/([^/?]+)(\/\w+)?(?:\?(.*))?$/.exec(path)!;
      return ask(`api/profiles/[id]${leaf ?? ''}`, decodeURIComponent(profileId), query);
    },
  },
});
const page = async () => {
  const found = await visitor.explore.readPublicProfile(OPEN);
  assert.ok(found);
  return found;
};

beforeEach(() => {
  Object.assign(web.state, { refuseTokenless: true, databaseDown: false, data: [] });
  [logs, favorites, lists, cover] = [[log(1)], [favorite(1)], [list(1)], {}];
});

test('a visitor opens a public profile although the Data API refuses calls without a token', async () => {
  const found = await page();
  assert.deepEqual([found.card.name, found.card.bio], ['Paula', 'Oi']);
  assert.deepEqual(found.diary.entries.map((entry) => entry.review), ['Resenha 1']);
  assert.deepEqual(found.favorites.map((entry) => entry.game.title), ['Jogo 1']);
  assert.deepEqual(found.lists.map((entry) => [entry.title, entry.item_count]), [['Lista 1', 1]]);
  assert.ok(found.stats.visible);
  assert.deepEqual([found.stats.followers, found.stats.logs, found.stats.average_rating, found.stats.finished], [2, 1, 8, 1]);
});

test('the sections of the page share one request, and pointing at a person asks for nothing', async () => {
  let requests = 0;
  const counted = new DataClient({ clubId: null, api: { request: async () => ((requests += 1), ask('api/profiles/[id]', OPEN)) } });
  const session = { ready: true, userId: null, isDemo: false, sessionEpoch: 1, dataClient: counted, dataPort: () => null, newId: () => '', notify: { show() {}, dismiss() {} } };
  const client = createQueryClient();
  prefetchPerson(client, session, { id: OPEN, name: 'Paula', avatar_url: null });
  assert.equal(requests, 0);
  const [card, found] = await Promise.all([client.fetchQuery(publicProfileQuery(session, OPEN)), readVisitorProfile(client, session, OPEN), readVisitorProfile(client, session, OPEN)]);
  assert.deepEqual([card?.name, found?.lists.length, requests], ['Paula', 1, 1]);
  client.clear();
});

test('a locked, deleted or missing profile gets the same answer, with the same reads, on every route', async () => {
  for (const [route, query] of ROUTES) {
    const answer = async (profileId: string) => {
      const response = await ask(route, profileId, query);
      return { status: response.status, headers: [...response.headers], body: await response.text(), reads: web.state.data };
    };
    const missing = await answer(id(2, 99));
    assert.equal(missing.status, 404, route);
    assert.deepEqual(JSON.parse(missing.body), { error: 'Perfil não encontrado.' });
    for (const closed of [LOCKED, HALF_LOCKED, DELETED]) assert.deepEqual(await answer(closed), missing, `${route} ${closed}`);
    const malformed = await answer('nao-e-um-id');
    assert.deepEqual([malformed.status, malformed.body], [missing.status, missing.body]);
  }
  assert.equal(await visitor.explore.readPublicProfile(LOCKED), null);
});

test('records for followers, private ones and games of a closed club never leave the server, nor count', async () => {
  const hidden = [log(2, { visibility: 'followers', review: 'Segredo' }), log(3, { visibility: 'private', review: 'Segredo' }), log(9, { game: game(9, CLUB), review: 'Segredo' })];
  logs = [log(1), ...hidden.map((row) => ({ ...row, rating: 1 }))];
  const response = await ask('api/profiles/[id]', OPEN);
  const body = await response.text();
  assert.doesNotMatch(body, SECRET);
  const { stats, diary } = JSON.parse(body);
  assert.equal(diary.entries.length, 1);
  assert.deepEqual([stats.logs, stats.games_logged, stats.reviews, stats.likes, stats.average_rating, stats.finished], [1, 1, 1, 1, 8, 1]);
  const older = await (await ask('api/profiles/[id]/diary', OPEN, 'offset=0')).text();
  assert.doesNotMatch(older, SECRET);
  assert.equal(JSON.parse(older).entries.length, 1);
});

test('lists for followers, private ones and lists made only of club games never leave the server, nor count', async () => {
  lists = [
    list(1, { items: [{ position: 1, game: game(9, CLUB) }, { position: 2, game: game(1) }] }),
    list(2, { visibility: 'followers', title: 'Segredo' }),
    list(3, { visibility: 'private', title: 'Segredo' }),
    list(4, { title: 'Segredo', items: [{ position: 1, game: game(9, CLUB) }] }),
  ];
  const body = await (await ask('api/profiles/[id]', OPEN)).text();
  assert.doesNotMatch(body, SECRET);
  const found = JSON.parse(body);
  assert.deepEqual(found.lists.map((entry: { title: string; item_count: number }) => [entry.title, entry.item_count]), [['Lista 1', 1]]);
  assert.equal(found.stats.lists, 1);
});

test('hidden favourites and club games stay out of the favourites and of the cover', async () => {
  favorites = [favorite(1), favorite(2, { position: null, hidden: true, game: { ...game(2), title: 'Segredo' } }), favorite(9, { game: game(9, CLUB) })];
  cover = { backdrop_game_ids: [id(1, 9), id(1, 1)], backdrop_framing: { [id(1, 9)]: { zoom: 2 }, [id(1, 1)]: { zoom: 3 } } };
  const body = await (await ask('api/profiles/[id]', OPEN)).text();
  assert.doesNotMatch(body, SECRET);
  assert.ok(!body.includes(id(1, 9)) && !body.includes(id(1, 2)));
  const found = JSON.parse(body);
  assert.deepEqual(found.favorites.map((entry: { game: { title: string } }) => entry.game.title), ['Jogo 1']);
  assert.deepEqual([found.showcase.gameIds, found.showcase.framing], [[id(1, 1)], { [id(1, 1)]: { zoom: 3 } }]);
});

test('a locked follower is counted but never named', async () => {
  const response = await ask('api/profiles/[id]/people', OPEN, 'direction=followers');
  const body = await response.text();
  assert.doesNotMatch(body, SECRET);
  assert.ok(!body.includes(LOCKED_FOLLOWER));
  const found = JSON.parse(body);
  assert.deepEqual([found.people.map((who: { name: string }) => who.name), found.total, found.hidden], [['Caio'], 2, 1]);
  assert.equal((await ask('api/profiles/[id]/people', OPEN, 'direction=todos')).status, 400);
});

test('a profile that locks closes on the next read, because nobody keeps a copy', async () => {
  const open = await ask('api/profiles/[id]', OPEN);
  assert.deepEqual([open.status, open.headers.get('cache-control')], [200, 'private, no-store']);
  cover = { can_view: false, profile_locked: true };
  assert.equal((await ask('api/profiles/[id]', OPEN)).status, 404);
  assert.deepEqual([...web.state.dataCache.keys()].filter((key) => !key.startsWith('visitor-database,')), []);
});

test('with the club database down the visitor sees a failure, not a missing profile', async () => {
  web.state.databaseDown = true;
  for (const [route, query] of ROUTES) assert.equal((await ask(route, OPEN, query)).status, 503, route);
  await assert.rejects(visitor.explore.readPublicProfile(OPEN), { message: visitorLabels.failed });
});

test('a signed-in caller of the route is answered with their own token', async () => {
  assert.equal((await ask('api/profiles/[id]', OPEN, undefined, 'member')).status, 200);
  assert.deepEqual([...new Set(web.state.data.map((read) => read.split(' ')[0]))], ['member']);
});
