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

