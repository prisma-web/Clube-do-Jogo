import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const game = (id: string) => ({
  id, title: id, image_url: null, release_year: 2020, created_by: 'someone', platforms: ['PC'],
  ...(id.startsWith('announced') ? { announced_at: '2026-12-10', announced_source: 'wikidata-p6949' } : {}),
});
const games = (prefix: string, count: number) => Array.from({ length: count }, (_, n) => game(`${prefix}${n}`));

let claims: { sub: string } | null = null;
let rpc: Record<string, { data: unknown; error: unknown }> = {};
let searches: Array<{ query: string; sort?: string; limit?: number }> = [];
let catalogDown = false;
let rankedDown = false;
let catalogHeld: Promise<void> | null = null;
let rankedAsked = () => {};
let sessions: string[] = [];

const client = (session: string) => ({
  rpc: async (name: string) => {
    sessions.push(`${session}:${name}`);
    return rpc[name] ?? { data: null, error: { message: `no ${name}` } };
  },
  from: (table: string) => {
    sessions.push(`${session}:${table}`);
    rankedAsked();
    let ids: string[] = [];
    const query = {
      select: () => query,
      in: (_column: string, values: string[]) => ((ids = values), query),
      is: () => query,
      then: (resolve: (value: unknown) => void) =>
        resolve(rankedDown ? { data: null, error: { message: 'down' } } : { data: ids.map((id) => ({ ...game(id), description: `About ${id}.`, screenshot_urls: [`https://img.test/${id}.jpg`] })), error: null }),
    };
    return query;
  },
});

mock.module('next/cache', { exports: { unstable_cache: (read: () => Promise<unknown>) => read } });
mock.module('../../apps/web/src/lib/supabase/server', {
  exports: {
    createClient: async () => client('request'),
    createVisitorClient: () => client('visitor'),
    getRequestClaims: async () => claims,
  },
});
mock.module('../../apps/web/src/lib/catalog', {
  exports: {
    catalog: {
      search: async (query: string, options: { sort?: string; limit?: number } = {}) => {
        if (catalogDown) throw new Error('catalog down');
        await catalogHeld;
        searches.push({ query, sort: options.sort, limit: options.limit });
        return games(options.sort ?? 'found', options.limit ?? 24);
      },
    },
  },
});
mock.module('../../apps/web/src/lib/catalog-projection', {
  exports: {
    projectCatalogGames: async (found: unknown) => found,
    projectCatalogEntries: async (found: Array<ReturnType<typeof game>>) => found.map((source) => ({ source, game: source })),
  },
});

const home = import('../../apps/web/src/app/api/explore/route');
const all = import('../../apps/web/src/app/api/search/all/route');
const community = (trending: number) => ({
  posts: [], reviews: [], lists: [{ id: 'one' }], people: [{ id: 'a' }, { id: 'b' }],
  trending: games('community', trending).map((item) => ({ game: item, people: 2 })),
});

const explore = (query = '', headers: Record<string, string> = {}) => new Request(`https://clube.test/api/explore${query}`, { headers });
const SHARED = 'public, s-maxage=120, stale-while-revalidate=600';
const SESSION_COOKIE = { cookie: 'clube-tema=noite; sb-abcd-auth-token.0=base64-eyJhY2Nlc3NfdG9rZW4iOiJtZW1iZXIifQ' };

mock.method(console, 'error', () => undefined);

beforeEach(() => {
  claims = null;
  rpc = {};
  searches = [];
  catalogDown = false;
  rankedDown = false;
  catalogHeld = null;
  rankedAsked = () => {};
  sessions = [];
});

test('/api/explore keeps community trends when there are enough and drops thin sections', async () => {
  rpc.explore_home = { data: community(4), error: null };
  const body = await (await (await home).GET(explore())).json();
  assert.deepEqual(searches.map(({ sort }) => sort).sort(), ['announced', 'anticipated', 'recent']);
  assert.equal(body.trending[0].people, 2);
  assert.deepEqual([body.lists.length, body.people.length, body.recent.length, body.upcoming.length, body.announced.length], [0, 2, 12, 12, 12]);
  assert.ok(!JSON.stringify(body.recent).includes('created_by'), 'a visitor gets the public columns only');
  assert.ok(!JSON.stringify(body.announced).includes('created_by'), 'announced games carry the public columns only');
  assert.deepEqual(body.announced[0].announcement, { announced_at: '2026-12-10', source: 'wikidata-p6949' });
});

test('/api/explore sends only the game fields the home shows', async () => {
  rpc.explore_home = { data: community(4), error: null };
  const body = await (await (await home).GET(explore())).json();
  for (const item of [...body.recent, ...body.upcoming, ...body.announced.map((entry: { game: unknown }) => entry.game), body.featured]) assert.ok(!('platforms' in item), item.id);
  assert.equal(body.featured.description, 'About community0.');
});

test('/api/explore shows the saved trending list as it is and never fills it with arbitrary catalog games', async () => {
  rpc.explore_home = { data: community(3), error: null };
  let body = await (await (await home).GET(explore())).json();
  assert.deepEqual(body.trending, [], 'a thin list is hidden, not padded');
  assert.ok(!searches.some(({ sort }) => sort === 'popular'));
  rpc.explore_home = { data: null, error: { message: 'down' } };
  const response = await (await home).GET(explore());
  body = await response.json();
  assert.deepEqual([response.status, body.trending, body.recent.length], [200, [], 12]);
});

test('/api/explore answers 503 only when nothing can be read', async () => {
  catalogDown = true;
  rpc.explore_home = { data: community(4), error: null };
  const partial = await (await home).GET(explore());
  assert.deepEqual([partial.status, (await partial.json()).recent], [200, []]);
  rpc = {};
  assert.equal((await (await home).GET(explore())).status, 503);
});

test('/api/explore lets the CDN share only a complete home read by a visitor on the anonymous address', async () => {
  rpc.explore_home = { data: community(4), error: null };
  const cache = async (query: string, headers?: Record<string, string>) =>
    (await (await home).GET(explore(query, headers))).headers.get('cache-control');
  assert.equal(await cache('?anonymous=1'), SHARED);
  assert.equal(await cache(''), 'private, no-store');
  claims = { sub: 'member-1' };
  assert.equal(await cache('?anonymous=1', SESSION_COOKIE), 'private, no-store', 'a member never gets a shared copy');
  claims = null;
  rpc = {};
  assert.equal(await cache('?anonymous=1'), 'private, no-store', 'a home missing a section is not shared');
});

test('/api/explore reads a shared visitor home without any member session', async () => {
  rpc.explore_home = { data: community(4), error: null };
  const response = await (await home).GET(explore('?anonymous=1'));
  assert.equal(response.headers.get('cache-control'), SHARED);
  assert.deepEqual(sessions, ['visitor:explore_home', 'visitor:games'], 'the shared copy comes from a client with no cookies and no token');
  assert.ok(!JSON.stringify((await response.json()).recent).includes('created_by'), 'the shared copy carries the public columns only');
});

test('/api/explore never shares a request that carries a session, even when the session cannot be verified', async () => {
  rpc.explore_home = { data: community(4), error: null };
  claims = null;
  for (const headers of [SESSION_COOKIE, { authorization: 'Bearer member-token' }]) {
    sessions = [];
    const response = await (await home).GET(explore('?anonymous=1', headers));
    assert.equal(response.headers.get('cache-control'), 'private, no-store', JSON.stringify(headers));
    assert.deepEqual(sessions, ['request:explore_home', 'request:games'], JSON.stringify(headers));
  }
});

test('/api/explore features the top trending game in full and keeps the rest of the home when that read fails', async () => {
  rpc.explore_home = { data: community(4), error: null };
  let body = await (await (await home).GET(explore())).json();
  assert.equal(body.featured.id, 'community0');
  assert.deepEqual(body.featured.screenshot_urls, ['https://img.test/community0.jpg']);
  assert.ok(!JSON.stringify(body.featured).includes('created_by'), 'the featured game carries the public columns only');
  rankedDown = true;
  const response = await (await home).GET(explore('?anonymous=1'));
  body = await response.json();
  assert.deepEqual([response.status, body.trending.length, body.recent.length], [200, 4, 12]);
  assert.equal(response.headers.get('cache-control'), 'private, no-store', 'a home without its featured read is not shared');
});

test('/api/explore asks for the trending games while the catalog sections are still loading', { timeout: 5_000 }, async () => {
  claims = { sub: 'member-1' };
  rpc.explore_home = { data: community(4), error: null };
  catalogHeld = new Promise((resolve) => (rankedAsked = resolve));
  const body = await (await (await home).GET(explore())).json();
  assert.deepEqual([body.featured.id, body.recent.length], ['community0', 12]);
});

test('/api/search/all brings a few games, lists and people, each saying if there is more', async () => {
  claims = { sub: 'member-1' };
  rpc.search_lists = { data: { items: [{ id: 'list' }], has_more: true }, error: null };
  const response = await (await all).GET(new Request('https://clube.test/api/search/all?q=%20hades%20%20ii'));
  const body = await response.json();
  assert.deepEqual(Object.keys(body), ['games', 'lists', 'people']);
  assert.deepEqual(searches, [{ query: 'hades ii', sort: undefined, limit: 6 }]);
  assert.deepEqual([body.games.hasMore, body.lists.hasMore, body.people], [true, true, { items: [], hasMore: false }]);
  assert.equal((await (await all).GET(new Request('https://clube.test/api/search/all?q=a'))).status, 400);
});
