import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { openWebRoutes } from '../fixtures/web-routes';

const HOUR = 60 * 60_000;
mock.method(console, 'error', () => undefined);
mock.method(console, 'warn', () => undefined);
let now = Date.UTC(2026, 11, 23, 12);
mock.timers.enable({ apis: ['Date'], now });
const web = await openWebRoutes('cloudflare');
const { DataClient } = await import('@clube-do-jogo/data');
const { readListsPage, readPeoplePage, readSearchAll } = await import('@clube-do-jogo/client');
const { cloudflareBackend } = await import('@clube-do-jogo/domain/auth');
const { createWebCfPorts } = await import('../../apps/web/src/lib/cf-ports');

const id = (kind: number, n: number) => `${String(kind).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const many = <T>(count: number, make: (n: number) => T) => Array.from({ length: count }, (_, n) => make(n));
const person = (n: number, name = `Pessoa ${n}`) => ({ id: id(2, n), name, avatar_url: null, avatar_crop: null, bio: null, favorites: [] });
interface GameRow { id: string; genres: string[]; release_year: number | null; custom_club_id: string | null }
interface ListRow { id: string; title: string; owner: ReturnType<typeof person>; games: GameRow[]; answered: boolean }
const game = (n: number, genres: string[] = [], release_year: number | null = 2020, custom_club_id: string | null = null): GameRow => ({ id: id(1, n), genres, release_year, custom_club_id });
const list = (n: number, extra: Partial<ListRow> = {}): ListRow => ({ id: id(3, n), title: `Lista ${n}`, owner: person(n), games: [game(n)], answered: true, ...extra });

let lists: ListRow[];
let people: ReturnType<typeof person>[];
let deleted: string[];
const page = <T>(items: T[], { page_offset = 0, page_size = 24 }: { page_offset?: number; page_size?: number }) => ({
  items: items.slice(page_offset, page_offset + page_size),
  has_more: items.length > page_offset + page_size,
});
const card = ({ id: listId, title, owner, games }: ListRow) => ({
  kind: 'list', id: listId, created_at: '2026-12-01T00:00:00Z', user: { id: owner.id, name: owner.name, avatar_url: null, avatar_crop: null },
  list: { id: listId, title, description: null, ranked: false, visibility: 'public', item_count: games.length, covers: [] },
});
web.state.rpcs = {
  public_game_lists: (body) => page(lists.filter((row) => row.answered && row.games.some((item) => item.id === body.target_game)).map(card), body),
  search_people: (body) => page(people, body),
};
web.state.tables = {
  game_logs: () => [],
  game_lists: (filters) => {
    assert.equal(filters.get('visibility'), 'eq.public');
    assert.equal(filters.get('game_list_items.games.custom_club_id'), 'is.null');
    return lists.map((row) => ({
      id: row.id,
      game_list_items: row.games.filter((item) => item.custom_club_id === null).map((games) => ({ game_id: games.id, games })),
    }));
  },
  profiles: (filters) => (filters.get('deleted_at') === 'is.null' ? lists.map(({ owner }) => owner).filter((who) => !deleted.includes(who.id)).map((who) => ({ id: who.id })) : []),
};

const VISITOR = { userId: null, isDemo: false };
let asked: string[] = [];
const signedOut: typeof fetch = async (input, init) =>
  new URL(new Request(input, init).url).pathname.startsWith('/v1/auth/') ? Response.json({ error: 'no_session' }, { status: 401 }) : fetch(input, init);
const dataClient = new DataClient({
  clubId: null,
  port: createWebCfPorts(cloudflareBackend(process.env.NEXT_PUBLIC_CF_API_URL, process.env.NEXT_PUBLIC_NEON_DATA_API_URL)!, { fetch: signedOut }).port(null),
  api: {
    request: async (path: string) => {
      const url = new URL(path, 'http://localhost');
      asked.push(path);
      return web.call({ route: url.pathname.slice(1), query: url.search.slice(1), as: 'visitor', status: 200 });
    },
  },
});
const ids = (found: { items: Array<{ id: string }> }) => found.items.map((item) => item.id);

beforeEach(() => {
  mock.timers.setTime((now += HOUR));
  Object.assign(web.state, { refuseTokenless: true, databaseDown: false, data: [] });
  web.state.dataCache.clear();
  [lists, people, deleted, asked] = [many(3, (n) => list(n)), many(3, (n) => person(n)), [], []];
});

test('a visitor opens the public lists and the active people although the Data API refuses calls without a token', async () => {
  const found = await readListsPage(dataClient, VISITOR, {});
  assert.deepEqual([ids(found), found.hasMore], [[id(3, 0), id(3, 1), id(3, 2)], false]);
  assert.deepEqual(ids(await readPeoplePage(dataClient, VISITOR, '', 0, 2)), [id(2, 0), id(2, 1)]);
  assert.equal((await readSearchAll(dataClient, VISITOR, '')).lists.items.length, 3);
});


test('nothing private, from a closed club, a locked profile or a deleted account reaches a visitor', async () => {
  const club = 'c0000000-0000-4000-8000-000000000001';
  lists = [
    list(0),
    list(1, { title: 'Privada ou de perfil trancado', answered: false }),
    list(2, { title: 'Só do clube', games: [game(2, ['Role-playing (RPG)'], 1999, club)] }),
    list(3, { title: 'De conta apagada' }),
    list(4, { title: 'Pública com jogo do clube', games: [game(4), game(5, ['Puzzle'], 1998, club)] }),
  ];
  deleted = [id(2, 3)];
  assert.deepEqual(ids(await readListsPage(dataClient, VISITOR, {})), [id(3, 0), id(3, 4)]);
  for (const search of ['Privada', 'Só do clube', 'apagada', 'Pessoa 1', 'Pessoa 3']) assert.deepEqual(ids(await readListsPage(dataClient, VISITOR, { search })), [], search);
  assert.deepEqual(ids(await readListsPage(dataClient, VISITOR, { year: '1998' })), [], 'the game of a club does not answer a filter');
  assert.deepEqual(ids(await readListsPage(dataClient, VISITOR, { genre: '9' })), []);
});

test('genre and year must match in the same game, and the order can be by size', async () => {
  const [rpg, puzzle] = [['Role-playing (RPG)'], ['Puzzle']];
  lists = [
    list(0, { games: [game(1, rpg, 2020), game(2, puzzle, 1999)] }),
    list(1, { games: [game(1, rpg, 2020), game(3, rpg, 1999), game(4, [], null)] }),
    list(2, { games: [game(4, [], null)] }),
  ];
  const found = async (filters: Parameters<typeof readListsPage>[2]) => ids(await readListsPage(dataClient, VISITOR, filters));
  assert.deepEqual(await found({ genre: '12' }), [id(3, 0), id(3, 1)]);
  assert.deepEqual(await found({ year: '1999' }), [id(3, 0), id(3, 1)]);
  assert.deepEqual(await found({ genre: '12', year: '1999' }), [id(3, 1)]);
  assert.deepEqual(await found({ genre: '15' }), []);
  assert.deepEqual(await found({ sort: 'size' }), [id(3, 1), id(3, 0), id(3, 2)]);
  assert.deepEqual(await found({ search: 'lista 2', sort: 'recent' }), [id(3, 2)]);
});

test('pages follow each other without repeating', async () => {
  lists = many(50, (n) => list(n));
  people = many(50, (n) => person(n));
  for (const [read, rows] of [
    [(offset: number) => readListsPage(dataClient, VISITOR, {}, offset), lists],
    [(offset: number) => readPeoplePage(dataClient, VISITOR, 'pessoa', offset), people],
  ] as const) {
    const pages = [await read(0), await read(24), await read(48)];
    assert.deepEqual(pages.flatMap(ids), rows.map((row) => row.id));
    assert.deepEqual(pages.map(({ hasMore }) => hasMore), [true, true, false]);
  }
});

test('with the club database down the visitor is told so, and nobody caches the answer', async () => {
  web.state.databaseDown = true;
  await assert.rejects(readListsPage(dataClient, VISITOR, {}), /Não foi possível carregar as listas\./);
  await assert.rejects(readPeoplePage(dataClient, VISITOR, ''), /Não foi possível carregar as pessoas\./);
  const response = await web.call({ route: 'api/explore/lists', as: 'visitor', status: 503 });
  assert.deepEqual([response.status, response.headers.get('cache-control')], [503, 'private, no-store']);
});

test('odd requests are refused before any read', async () => {
  for (const query of ['offset=-1', 'offset=1.5', 'limit=0', 'limit=41', 'genre=rpg', 'year=99999', 'sort=owner', `q=${'a'.repeat(121)}`]) {
    const response = await web.call({ route: 'api/explore/lists', query, as: 'visitor', status: 400 });
    assert.equal(response.status, 400, query);
    assert.deepEqual(web.state.data, [], query);
  }
});

test('someone signed in still reads with their own token, straight from the Data API', async () => {
  const calls: unknown[] = [];
  const answer = (name: string) => async (query: object) => (calls.push([name, JSON.parse(JSON.stringify(query))]), { items: [], hasMore: false });
  const explore = { searchLists: answer('lists'), searchPeople: answer('people'), searchPublicLists: answer('public lists'), searchPublicPeople: answer('public people') };
  const member = { userId: id(2, 0), isDemo: false };
  await readListsPage({ explore } as unknown as typeof dataClient, member, { search: 'rpg', genre: '12', year: '1999', sort: 'size' }, 24);
  await readPeoplePage({ explore } as unknown as typeof dataClient, member, '');
  assert.deepEqual(calls, [
    ['lists', { search: 'rpg', genre: 12, yearFrom: 1999, yearTo: 1999, sort: 'size', offset: 24 }],
    ['people', { sort: 'suggested', offset: 0 }],
  ]);
});
