import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { distinct, openWebRoutes } from '../fixtures/web-routes';

const HOUR = 60 * 60_000;
const PAUSE = 10 * 60_000;
const SHARED = 'public, s-maxage=120, stale-while-revalidate=600';
const PRIVATE = 'private, no-store';

const log = mock.method(console, 'error', () => undefined);
mock.method(console, 'warn', () => undefined);
let now = Date.UTC(2026, 11, 21, 12);
mock.timers.enable({ apis: ['Date'], now });
const web = await openWebRoutes('cloudflare');

const id = (kind: number, n: number) => `${String(kind).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, 'a')}`;
const many = <T>(count: number, make: (n: number) => T) => Array.from({ length: count }, (_, n) => make(n));
const card = (person: string) => ({ id: person, name: `Pessoa ${person}`, avatar_url: null, avatar_crop: null });
const [GAME, QUIET, CROWDED] = [id(1, 1), id(1, 2), id(1, 3)];
const [ANA, BIA, GONE] = [id(2, 1), id(2, 2), id(2, 3)];

interface Row { id: string; user: string; games: string[]; answered?: boolean }
let reviews: Row[];
let lists: Row[];
let live: string[];

const page = <T>(items: T[], { page_offset = 0, page_size = 6 }: { page_offset?: number; page_size?: number }) => ({
  items: items.slice(page_offset, page_offset + page_size),
  has_more: items.length > page_offset + page_size,
});
const answered = (rows: Row[], game: unknown) => rows.filter((row) => row.answered !== false && row.games.includes(String(game)));
web.state.rpcs = {
  public_game_reviews: (body) =>
    page(answered(reviews, body.target_game).map((row) => ({ id: row.id, created_at: '2026-12-01T00:00:00Z', user: card(row.user), rating: 8, review: `Resenha ${row.id}`, spoiler: false })), body),
  public_game_lists: (body) =>
    page(answered(lists, body.target_game).map((row) => ({ kind: 'list', id: row.id, created_at: '2026-12-01T00:00:00Z', user: card(row.user), list: { id: row.id, title: `Lista ${row.id}`, description: null, ranked: false, visibility: 'public', item_count: row.games.length, covers: [] } })), body),
};
web.state.tables = {
  game_logs: (filters) => {
    assert.deepEqual([filters.get('visibility'), filters.get('review')], ['eq.public', 'not.is.null']);
    return reviews.flatMap((row) => row.games.map((game_id) => ({ game_id })));
  },
  game_lists: (filters) => {
    assert.deepEqual(
      [filters.get('select'), filters.get('visibility'), filters.get('game_list_items.games.custom_club_id')],
      ['id,game_list_items(game_id,games!inner(custom_club_id,genres,release_year))', 'eq.public', 'is.null'],
    );
    return lists.map((row) => ({ id: row.id, game_list_items: row.games.map((game_id) => ({ game_id, games: { custom_club_id: null, genres: [], release_year: null } })) }));
  },
  profiles: (filters) => (filters.get('deleted_at') === 'is.null' ? live.filter((person) => filters.get('id')?.includes(person)).map((person) => ({ id: person })) : []),
};

beforeEach(() => {
  log.mock.resetCalls();
  mock.timers.setTime((now += HOUR));
  Object.assign(web.state, { refuseTokenless: true, databaseDown: false });
  live = [ANA, BIA];
  reviews = [{ id: id(3, 1), user: ANA, games: [GAME] }];
  lists = [{ id: id(4, 1), user: BIA, games: [QUIET, GAME] }];
});

type Page = { items: Array<{ id: string }>; hasMore: boolean };
async function visit(section: 'reviews' | 'lists', game = GAME, query = 'anonymous=1', headers: Record<string, string> = {}) {
  const response = await web.call({ route: `api/games/[id]/${section}`, as: 'visitor', params: { id: game }, query, headers, status: 200 });
  assert.equal(response.status, 200);
  const body = (await response.json()) as Page;
  return { ids: body.items.map((item) => item.id), hasMore: body.hasMore, cache: response.headers.get('cache-control'), text: JSON.stringify(body) };
}

test('a visitor sees the public reviews and lists of a game although the Data API refuses calls without a token', async () => {
  const seen = await visit('reviews');
  assert.deepEqual([seen.ids, seen.hasMore, seen.cache], [[id(3, 1)], false, SHARED]);
  assert.ok(!seen.text.includes('service-token'));
  assert.deepEqual((await visit('lists')).ids, [id(4, 1)]);
  assert.deepEqual((await visit('lists', QUIET)).ids, [id(4, 1)]);
  assert.deepEqual((await visit('reviews', QUIET)).ids, []);
  assert.deepEqual((await visit('reviews', GAME.toUpperCase())).ids, [id(3, 1)]);
});

test('a token nobody issued reads the visitor copy, and no shared cache keeps the answer', async () => {
  const seen = await visit('reviews', GAME, '', { authorization: 'Bearer falso' });
  assert.deepEqual([seen.ids, seen.cache], [[id(3, 1)], PRIVATE]);
});

test('the service token skips row-level security, so accounts that are not live are left out', async () => {
  reviews.push({ id: id(3, 2), user: GONE, games: [GAME] });
  lists.push({ id: id(4, 2), user: GONE, games: [GAME] });
  for (const section of ['reviews', 'lists'] as const) {
    const seen = await visit(section);
    assert.equal(seen.ids.length, 1, section);
    assert.ok(!seen.text.includes(GONE), section);
  }
});

test('only what the public functions answer is shown, whatever else the tables hold', async () => {
  reviews.push({ id: id(3, 3), user: ANA, games: [GAME], answered: false });
  lists.push({ id: id(4, 3), user: ANA, games: [GAME], answered: false });
  assert.deepEqual([(await visit('reviews')).ids, (await visit('lists')).ids], [[id(3, 1)], [id(4, 1)]]);
});

test('pages do not repeat and say when there is more', async () => {
  reviews = many(30, (n) => ({ id: id(3, n), user: ANA, games: [CROWDED] }));
  lists = many(30, (n) => ({ id: id(4, n), user: ANA, games: [CROWDED] }));
  for (const [section, rows] of [['reviews', reviews], ['lists', lists]] as const) {
    const pages = [];
    for (let offset = 0; offset < 30; offset += 6) pages.push(await visit(section, CROWDED, `anonymous=1&offset=${offset}`));
    assert.deepEqual(pages.flatMap(({ ids }) => ids), rows.map((row) => row.id), section);
    assert.deepEqual(pages.map(({ hasMore }) => hasMore), [true, true, true, true, false], section);
  }
});

test('one read an hour serves every game, and what became private is gone at the next', async () => {
  await visit('reviews');
  assert.deepEqual(distinct(web.state.data), [
    'service GET game_lists', 'service GET game_logs', 'service GET profiles', 'service POST rpc/explore_home', 'service POST rpc/public_game_lists',
    'service POST rpc/public_game_reviews', 'service POST rpc/search_people',
  ]);
  reviews = [];
  for (const game of [GAME, QUIET, CROWDED, ...many(50, (n) => id(1, 100 + n))])
    for (const section of ['reviews', 'lists'] as const) {
      await visit(section, game);
      assert.deepEqual(web.state.data, []);
    }
  assert.deepEqual((await visit('reviews')).ids, [id(3, 1)]);
  mock.timers.setTime((now += HOUR));
  assert.deepEqual((await visit('reviews')).ids, []);
});

test('with the club database down the sections stay empty, uncached, and are asked again after a pause', async () => {
  web.state.databaseDown = true;
  const down = await visit('reviews');
  assert.deepEqual([down.ids, down.cache], [[], PRIVATE]);
  web.state.databaseDown = false;
  assert.deepEqual((await visit('reviews')).ids, []);
  assert.deepEqual(web.state.data, []);
  mock.timers.setTime((now += PAUSE));
  assert.deepEqual((await visit('reviews')).ids, [id(3, 1)]);
});

test('the visitor home answers without waiting for the copy of the game pages', async () => {
  let release = () => {};
  const { fetch } = globalThis;
  const held = new Promise<void>((resolve) => (release = resolve));
  globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
    if (new Request(...args).url.includes('/game_logs')) await held;
    return fetch(...args);
  }) as typeof fetch;
  try {
    assert.equal((await web.call({ route: 'api/explore', as: 'visitor', query: 'anonymous=1', status: 200 })).status, 200);
  } finally {
    release();
    globalThis.fetch = fetch;
  }
  await web.finishBackground();
  assert.deepEqual((await visit('reviews')).ids, [id(3, 1)]);
});
