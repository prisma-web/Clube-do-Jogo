import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { homePayload, type ExploreHome } from '@clube-do-jogo/domain';
import { distinct, GAME, openWebRoutes, type CatalogRow, type RouteCase } from '../fixtures/web-routes';

const HOUR = 60 * 60_000;
const START = Date.UTC(2026, 11, 20, 12);
const PAUSE = 10 * 60_000;
const COMMUNITY_READS = 6;
const LISTS_KEPT = 200;

const log = mock.method(console, 'error', () => undefined);
mock.method(console, 'warn', () => undefined);
mock.timers.enable({ apis: ['Date'], now: START });
const web = await openWebRoutes('cloudflare');

const id = (kind: number, n: number) => `${String(kind).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const catalogGame = (n: number, extra: Record<string, unknown> = {}): CatalogRow => {
  const title = `Jogo ${n}`;
  const payload = {
    id: id(1, n), title, aliases: [], description: `Sinopse ${n}`, release_year: 2020, release_date: '2020-09-17', duration_hours: 22.5, average_rating: 93.4,
    genres: ['role-playing video game'], platforms: ['Nintendo Switch'], image_url: `https://img.clube.test/${n}.webp`, screenshot_urls: [`https://img.clube.test/${n}-1.webp`],
    trailer_url: null, revision: 3, details: { schemaVersion: 4 }, ...extra,
  };
  return { id: id(1, n), title, payload };
};
const person = (n: number, name = `Pessoa ${n}`) => ({ id: id(2, n), name, avatar_url: null, avatar_crop: null, bio: null, favorites: [] });
const list = (n: number, title = `Lista ${n}`, user = person(n), description: string | null = null) => ({
  kind: 'list', id: id(3, n), created_at: '2026-12-01T00:00:00Z', user: { id: user.id, name: user.name, avatar_url: null, avatar_crop: null },
  list: { id: id(3, n), title, description, ranked: false, visibility: 'public', item_count: 1, covers: [] },
});
const without = (row: Record<string, unknown>, ...columns: string[]) => Object.fromEntries(Object.entries(row).filter(([column]) => !columns.includes(column)));
const memberOnly = (game: Record<string, unknown>) => without(game, 'release_date', 'created_by', 'merged_into', 'created_at');
const announced = (n: number) => ({ announced_at: `2026-12-0${n + 1}`, announced_source: n % 2 ? 'wikidata-created' : 'wikidata-p6949' });
const many = <T>(count: number, make: (n: number) => T) => Array.from({ length: count }, (_, n) => make(n));

const gameOf = (listId: string) => listId.replace(/^\d+/, '00000001');
let closed: string[] = [];
let trending: string[] = [];
let community: { people: ReturnType<typeof person>[]; lists: ReturnType<typeof list>[] };
let now = START;

const pageOf = <T>(items: T[], { page_offset = 0, page_size = 24 }: { page_offset?: number; page_size?: number }) => ({
  items: items.slice(page_offset, page_offset + page_size),
  has_more: items.length > page_offset + page_size,
});
web.state.rpcs = {
  explore_home: () => ({ posts: [], trending: trending.map((game) => ({ game: { id: game, title: game, image_url: null, release_year: null }, people: 3 })), reviews: [], lists: community.lists.slice(0, 8), people: community.people.slice(0, 12) }),
  public_game_lists: (body) => pageOf(community.lists.filter((row) => gameOf(row.id) === body.target_game), body),
  search_people: (body) => pageOf(community.people, body),
  project_catalog_games: ({ payloads }) =>
    (payloads as Array<Record<string, unknown>>).map(({ id: catalogId, ...record }) => {
      const payload = without(record, 'details', 'aliases', 'revision', 'announced_at', 'announced_source');
      const link = web.state.links.find((entry) => entry.catalog_id === catalogId);
      const gameId = link?.game_id ?? catalogId;
      if (web.state.links.some((entry) => entry.game_id === gameId && entry.catalog_id !== catalogId)) return { catalog_id: catalogId, game: null };
      return {
        catalog_id: catalogId,
        game: { ...payload, image_url: payload.image_url ?? '/game-placeholder.svg', id: gameId, igdb_id: link?.igdb_id ?? null, platform_ids: link?.platform_ids ?? [], custom_club_id: null, created_by: null, merged_into: null, created_at: '2026-12-01T00:00:00Z' },
      };
    }),
};

web.state.tables = {
  game_lists: (filters) =>
    community.lists.slice(0, Number(filters.get('limit'))).map((row) => ({ id: row.id, game_list_items: [{ game_id: gameOf(row.id), games: { custom_club_id: null, genres: [], release_year: null } }] })),
  profiles: (filters) =>
    filters.get('deleted_at') === 'is.null' ? (filters.get('id')?.match(/[0-9a-f-]{36}/g) ?? []).filter((who) => !closed.includes(who)).map((who) => ({ id: who })) : [],
};

const passTime = (ms: number) => mock.timers.setTime((now += ms));

beforeEach(async () => {
  log.mock.resetCalls();
  passTime(HOUR - (now % HOUR) + HOUR);
  await web.renewSession();
  web.state.dataCache.clear();
  community = { people: many(3, (n) => person(n)), lists: many(3, (n) => list(n)) };
  Object.assign(web.state, { catalog: many(5, (n) => catalogGame(n)), links: [], databaseDown: false, refuseTokenless: true });
  closed = [];
  trending = [];
});

const visit = async (route: string, entry: Partial<RouteCase> = {}) => {
  const response = await web.call({ route, as: 'visitor', status: 200, ...entry });
  await web.finishBackground();
  return response;
};
async function read<T>(route: string, entry: Partial<RouteCase> = {}): Promise<T> {
  const response = await visit(route, entry);
  assert.equal(response.status, 200, `${route} ${entry.query ?? ''}`);
  return (await response.json()) as T;
}
const signedIn = (route: string, entry: Partial<RouteCase> = {}) => web.call({ route, as: 'member', status: 200, ...entry });

type Section = { items: Array<{ id: string }>; hasMore: boolean };
type Everything = { games: { items: Array<Record<string, unknown>> }; lists: Section; people: Section };
type Home = { recent: Array<Record<string, unknown>>; people: unknown[]; lists: unknown[] };

const crawl = (round: number): RouteCase[] =>
  many(60, (n): RouteCase[] => {
    const key = round * 100 + n;
    const params = { id: id(1, key) };
    return [
      { route: 'api/discover', as: 'visitor', status: 200, query: `anonymous=1&source=${['popular', 'rated', 'recent', 'anticipated', 'announced'][n % 5]}&offset=${key}&q=termo${key}` },
      { route: 'api/discover', as: 'visitor', status: 401, query: `anonymous=1&source=${n % 2 ? 'friends' : 'ranking'}&club_id=${params.id}` },
      { route: 'api/search', as: 'visitor', status: 200, query: `anonymous=1&q=termo${key}` },
      { route: 'api/search/all', as: 'visitor', status: 200, query: `q=lista+${key}` },
      { route: 'api/explore/lists', as: 'visitor', status: 200, query: `q=lista+${key}&offset=${n}` },
      { route: 'api/explore/people', as: 'visitor', status: 200, query: `q=pessoa+${key}` },
      { route: 'api/explore', as: 'visitor', status: 200, query: `anonymous=1&volta=${key}` },
      { route: 'api/explore', as: 'visitor', status: 200, query: `volta=${key}`, headers: { authorization: `Bearer falso-${key}` } },
      { route: 'api/catalog/games/[id]', as: 'visitor', status: key < 5 ? 200 : 404, params },
      { route: 'api/games/[id]/mugshots', as: 'visitor', status: key < 5 ? 200 : 404, params },
      { route: 'api/games/[id]/reviews', as: 'visitor', status: 200, query: `anonymous=1&offset=${n * 6}`, params },
      { route: 'api/games/[id]/lists', as: 'visitor', status: 200, query: `offset=${n * 6}`, params },
    ];
  }).flat();

test('a crawler on hundreds of distinct addresses reads the club database once an hour', async () => {
  web.state.catalog = many(5, (n) => catalogGame(n, announced(n)));
  community = { people: many(900, (n) => person(n)), lists: many(900, (n) => list(n)) };
  for (let hour = 0; hour < 3; hour += 1) {
    const addresses = crawl(hour);
    assert.ok(addresses.length > 500);
    const reads: string[] = [];
    const awake = new Set<number>();
    for (const [n, entry] of addresses.entries()) {
      const response = await web.call(entry);
      await web.finishBackground();
      assert.equal(response.status, entry.status, `${entry.route}?${entry.query ?? ''}`);
      reads.push(...web.state.data);
      if (web.state.data.length) awake.add(n);
    }
    assert.equal(awake.size, 1, 'one address an hour reaches the club database');
    assert.equal(reads.length, COMMUNITY_READS + 2 + LISTS_KEPT + LISTS_KEPT / 100);
    assert.deepEqual(distinct(reads), [
      'service GET game_lists', 'service GET game_logs', 'service GET profiles', 'service POST rpc/explore_home', 'service POST rpc/public_game_lists', 'service POST rpc/search_people',
    ]);
    passTime(HOUR);
  }
});

test('visitors who arrive together share one read', async () => {
  const reads: string[] = [];
  await Promise.all(many(20, (n) => visit('api/search/all', { query: `q=pessoa+${n}` }).then(() => reads.push(...web.state.data))));
  await web.finishBackground();
  assert.equal(web.state.data.length, 8);
});

test('another server of the site uses the copy already read this hour', async () => {
  await read('api/explore', { query: 'anonymous=1' });
  web.state.data = [];
  const another = (await import(`../../apps/web/src/lib/visitor-community?servidor=${now}`)) as typeof import('../../apps/web/src/lib/visitor-community');
  const lists = await another.searchVisitorLists({ search: 'lista', sort: 'recent', offset: 0, limit: 4 });
  assert.equal(lists?.items.length, 3);
  assert.deepEqual(web.state.data, []);
});

const onHome = (sections: Record<string, unknown>) =>
  JSON.parse(JSON.stringify(homePayload({ recent: [], upcoming: [], announced: [], ...sections } as unknown as ExploreHome))) as Record<string, unknown>;

test('a visitor gets the ids and fields a member gets, linked games included', async () => {
  const linked = { catalog_id: id(1, 1), game_id: id(9, 1), igdb_id: 113112, platform_ids: [6, 130] };
  const takenOver = { catalog_id: id(1, 7), game_id: id(1, 2), igdb_id: null, platform_ids: null };
  Object.assign(web.state, { links: [linked, takenOver], catalog: [...many(5, (n) => catalogGame(n)), catalogGame(8, { image_url: null, trailer_url: 'https://youtu.be/1', release_date: null })] });
  type Page = { items: Array<{ game: Record<string, unknown> }> };
  const member = (await (await signedIn('api/discover', { query: 'source=rated' })).json()) as Page;
  assert.deepEqual(web.state.data, ['service POST rpc/project_catalog_games']);
  const visitor = await read<Page>('api/discover', { query: 'source=rated&anonymous=1' });
  assert.deepEqual(web.state.data, []);
  assert.deepEqual(visitor.items.map(({ game }) => game.id), [id(1, 0), id(9, 1), id(1, 3), id(1, 4), id(1, 8)]);
  assert.deepEqual(visitor.items.map(({ game }) => game), member.items.map(({ game }) => memberOnly(game)));

  const search = await read<Array<Record<string, unknown>>>('api/search', { query: 'q=jogo&anonymous=1' });
  const all = await read<Everything>('api/search/all', { query: 'q=jogo' });
  const home = await read<Home>('api/explore', { query: 'anonymous=1' });
  for (const games of [search, all.games.items]) assert.deepEqual(games, visitor.items.map(({ game }) => game));
  assert.deepEqual(home.recent, onHome({ recent: visitor.items.map(({ game }) => game) }).recent);
  for (const { game } of visitor.items) assert.deepEqual(await read('api/catalog/games/[id]', { params: { id: String(game.id) } }), game);
  for (const gone of [linked.catalog_id, id(1, 9)]) assert.equal((await visit('api/catalog/games/[id]', { params: { id: gone } })).status, 404, gone);
});

test('the trending games of a signed-out home are the same games their pages show, linked games included', async () => {
  const linked = { catalog_id: id(1, 1), game_id: id(9, 1), igdb_id: 113112, platform_ids: [6, 130] };
  Object.assign(web.state, { links: [linked] });
  trending = [linked.game_id, linked.catalog_id, id(1, 3), id(1, 4), id(1, 99)];
  type Trends = { featured: unknown; trending: Array<{ game: { id: string }; genres?: string[] }> };
  const home = await read<Trends>('api/explore', { query: 'anonymous=1' });
  assert.deepEqual(home.trending.map(({ game }) => game.id), trending);
  assert.deepEqual(home.trending.filter(({ genres }) => genres).map(({ game }) => game.id), [linked.game_id, id(1, 3), id(1, 4)]);
  assert.deepEqual(home.featured, onHome({ featured: await read('api/catalog/games/[id]', { params: { id: linked.game_id } }) }).featured);
});

test('a visitor gets announced games with their announcement, linked games included, without the club database', async () => {
  const linked = { catalog_id: id(1, 1), game_id: id(9, 1), igdb_id: 113112, platform_ids: [6, 130] };
  Object.assign(web.state, { links: [linked], catalog: many(5, (n) => catalogGame(n, n === 2 ? {} : announced(n))) });
  type Announced = { game: Record<string, unknown>; announcement: unknown };
  type Page = { items: Announced[] };
  const member = (await (await signedIn('api/discover', { query: 'source=announced' })).json()) as Page;
  assert.deepEqual(web.state.data, ['service POST rpc/project_catalog_games']);
  const visitor = await read<Page>('api/discover', { query: 'source=announced&anonymous=1' });
  assert.deepEqual(web.state.data, []);
  assert.deepEqual(
    visitor.items.map(({ game, announcement }) => [game.id, announcement]),
    [
      [id(1, 0), { announced_at: '2026-12-01', source: 'wikidata-p6949' }],
      [id(9, 1), { announced_at: '2026-12-02', source: 'wikidata-created' }],
      [id(1, 3), { announced_at: '2026-12-04', source: 'wikidata-created' }],
      [id(1, 4), { announced_at: '2026-12-05', source: 'wikidata-p6949' }],
    ],
  );
  assert.deepEqual(visitor.items, member.items.map(({ game, announcement }) => ({ game: memberOnly(game), announcement })));

  const home = await read<{ announced: Announced[] }>('api/explore', { query: 'anonymous=1' });
  assert.ok(!web.state.data.includes('service POST rpc/project_catalog_games'));
  assert.deepEqual(home.announced, onHome({ announced: visitor.items }).announced);
  web.state.dataCache.clear();
  const memberHome = (await (await signedIn('api/explore')).json()) as { announced: Announced[] };
  assert.ok(web.state.data.includes('service POST rpc/project_catalog_games'));
  assert.deepEqual(memberHome.announced, onHome({ announced: member.items }).announced);
});

test('a game page opened signed out keeps its id when the reader signs in, and only then the game is written', async () => {
  const params = { id: id(1, 3) };
  const visitor = await read<{ id: string }>('api/catalog/games/[id]', { params });
  assert.deepEqual(web.state.data, []);
  const member = (await (await signedIn('api/catalog/games/[id]', { params, rows: { games: [] } })).json()) as { id: string };
  assert.deepEqual(member, { ...visitor, created_at: '2026-12-01T00:00:00Z' });
  assert.deepEqual(web.state.data, ['member GET games', 'service POST rpc/project_catalog_games']);
  const known = await signedIn('api/catalog/games/[id]', { params: { id: GAME } });
  assert.equal(((await known.json()) as { id: string }).id, GAME);
  assert.deepEqual(web.state.data, ['member GET games'], 'a game the club already has is only read');
});

test('a signed-in reader never gets a game under another id', async () => {
  web.state.links = [{ catalog_id: id(1, 1), game_id: id(9, 1), igdb_id: null, platform_ids: null }];
  const response = await signedIn('api/catalog/games/[id]', { params: { id: id(1, 1) }, rows: { games: [] } });
  assert.equal(response.status, 404);
  assert.deepEqual(web.state.data, ['member GET games']);
});

test('a game that belongs to one club is not found here, whoever asks', async () => {
  const custom = { id: id(8, 1), title: 'Jogo do clube', custom_club_id: id(7, 1) };
  web.state.tables.games = (filters) => (filters.get('custom_club_id') === 'is.null' ? [] : [custom]);
  try {
    for (const as of ['member', 'visitor'] as const) {
      const response = await web.call({ route: 'api/catalog/games/[id]', as, status: 404, params: { id: custom.id } });
      assert.equal(response.status, 404, as);
      assert.ok(!(await response.text()).includes(custom.title), as);
    }
  } finally {
    delete web.state.tables.games;
  }
});

test('a person who hides the profile or deletes the account is gone within the hour', async () => {
  const ana = person(50, 'Ana Souza');
  community = { people: [ana, ...many(2, (n) => person(n))], lists: [list(50, 'Favoritos', ana), ...many(2, (n) => list(n))] };
  const seen = async () => {
    const { people, lists } = await read<Everything>('api/search/all', { query: 'q=ana+souza' });
    const home = await read<Home>('api/explore', { query: 'anonymous=1' });
    return [people.items.length, lists.items.length, JSON.stringify(home).includes('Ana Souza')];
  };
  assert.deepEqual(await seen(), [1, 1, true]);
  community = { people: community.people.filter(({ id: who }) => who !== ana.id), lists: community.lists.filter(({ user }) => user.id !== ana.id) };
  passTime(HOUR - 1);
  assert.deepEqual(await seen(), [1, 1, true], 'the copy lives to the end of its hour');
  passTime(1);
  assert.deepEqual(await seen(), [0, 0, false]);
});

test('the visitor search leaves out the lists of an account that is no longer live', async () => {
  closed = [person(1).id];
  const { lists } = await read<Everything>('api/search/all', { query: 'q=lista' });
  assert.deepEqual(lists.items.map((item) => item.id), [id(3, 0), id(3, 2)]);
});

test('a game taken down leaves every signed-out answer at once', async () => {
  const params = { id: id(1, 4) };
  assert.equal((await visit('api/catalog/games/[id]', { params })).status, 200);
  web.state.catalog = many(4, (n) => catalogGame(n));
  assert.equal((await visit('api/catalog/games/[id]', { params })).status, 404);
  assert.equal((await visit('api/games/[id]/mugshots', { params })).status, 404);
  for (const [route, query] of [['api/discover', 'anonymous=1'], ['api/search', 'q=jogo&anonymous=1'], ['api/search/all', 'q=jogo'], ['api/explore', 'anonymous=1']])
    assert.ok(!JSON.stringify(await read(route, { query })).includes(params.id), route);
});

test('signed-out search finds lists and people the way the database does', async () => {
  const joao = person(1, 'João Avilés');
  const avila = person(2, 'Maria Avila');
  community = { people: [avila, joao], lists: [list(1, 'Corridas', joao, 'kart e rally'), list(2, 'Kart com amigos', avila), list(3, 'Plataforma', avila, 'avi')] };
  const search = async (q: string) => {
    const { lists, people } = await read<Everything>('api/search/all', { query: `q=${encodeURIComponent(q)}` });
    return { lists: lists.items.map((item) => item.id), people: people.items.map((item) => item.id) };
  };
  assert.deepEqual(await search('kart'), { lists: [id(3, 2), id(3, 1)], people: [] });
  assert.deepEqual(await search('JOAO'), { lists: [id(3, 1)], people: [joao.id] });
  assert.deepEqual(await search('aviles joão'), { lists: [id(3, 1)], people: [joao.id] });
  assert.deepEqual(await search('maria'), { lists: [id(3, 2), id(3, 3)], people: [avila.id] });
  assert.deepEqual(await search('!!!'), { lists: [], people: [] });
  community.lists = many(9, (n) => list(n));
  passTime(HOUR);
  const { lists } = await read<Everything>('api/search/all', { query: 'q=lista' });
  assert.deepEqual([lists.items.length, lists.hasMore], [4, true]);
});

test('with the club database asleep or suspended the catalog still answers, and it is asked again after a pause', async () => {
  web.state.databaseDown = true;
  const home = await visit('api/explore', { query: 'anonymous=1' });
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('cache-control'), 'private, no-store');
  const body = (await home.json()) as Home;
  assert.deepEqual([body.recent.length, body.people, body.lists], [5, [], []]);
  assert.equal(web.state.data.length, 8, 'two tries');
  assert.equal(log.mock.callCount(), 2);
  web.state.databaseDown = false;
  const { games, lists, people } = await read<Everything>('api/search/all', { query: 'q=lista' });
  assert.deepEqual([games.items.length, lists.items, people.items], [5, [], []]);
  assert.deepEqual(web.state.data, []);
  passTime(PAUSE - 1);
  await read('api/search/all', { query: 'q=lista' });
  assert.deepEqual(web.state.data, []);
  passTime(1);
  assert.equal((await read<Everything>('api/search/all', { query: 'q=lista' })).lists.items.length, 3);
  assert.equal((await visit('api/explore', { query: 'anonymous=1' })).headers.get('cache-control'), 'public, s-maxage=120, stale-while-revalidate=600');
});
