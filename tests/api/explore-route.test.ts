import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const game = (id: string) => ({ id, title: id, image_url: null, release_year: 2020, created_by: 'someone' });
const games = (prefix: string, count: number) => Array.from({ length: count }, (_, n) => game(`${prefix}${n}`));

let claims: { sub: string } | null = null;
let rpc: Record<string, { data: unknown; error: unknown }> = {};
let searches: Array<{ query: string; sort?: string; limit?: number }> = [];
let catalogDown = false;

mock.module('../../apps/web/src/lib/supabase/server', {
  exports: {
    createClient: async () => ({ rpc: async (name: string) => rpc[name] ?? { data: null, error: { message: `no ${name}` } } }),
    getRequestClaims: async () => claims,
  },
});
mock.module('../../apps/web/src/lib/catalog', {
  exports: {
    catalog: {
      search: async (query: string, options: { sort?: string; limit?: number } = {}) => {
        if (catalogDown) throw new Error('catalog down');
        searches.push({ query, sort: options.sort, limit: options.limit });
        return games(options.sort ?? 'found', options.limit ?? 24);
      },
    },
  },
});
mock.module('../../apps/web/src/lib/catalog-projection', { exports: { projectCatalogGames: async (found: unknown) => found } });

const home = import('../../apps/web/src/app/api/explore/route');
const all = import('../../apps/web/src/app/api/search/all/route');
const community = (trending: number) => ({
  posts: [], reviews: [], lists: [{ id: 'one' }], people: [{ id: 'a' }, { id: 'b' }],
  trending: games('community', trending).map((item) => ({ game: item, people: 2 })),
});

mock.method(console, 'error', () => undefined);

beforeEach(() => {
  claims = null;
  rpc = {};
  searches = [];
  catalogDown = false;
});

test('/api/explore keeps community trends when there are enough and drops thin sections', async () => {
  rpc.explore_home = { data: community(4), error: null };
  const body = await (await (await home).GET()).json();
  assert.deepEqual(searches.map(({ sort }) => sort).sort(), ['anticipated', 'recent']);
  assert.equal(body.trending[0].people, 2);
  assert.deepEqual([body.lists.length, body.people.length, body.recent.length, body.upcoming.length], [0, 2, 12, 12]);
  assert.ok(!JSON.stringify(body.recent).includes('created_by'), 'a visitor gets the public columns only');
});

test('/api/explore shows the saved trending list as it is and never fills it with arbitrary catalog games', async () => {
  rpc.explore_home = { data: community(3), error: null };
  let body = await (await (await home).GET()).json();
  assert.deepEqual(body.trending, [], 'a thin list is hidden, not padded');
  assert.ok(!searches.some(({ sort }) => sort === 'popular'));
  rpc.explore_home = { data: null, error: { message: 'down' } };
  const response = await (await home).GET();
  body = await response.json();
  assert.deepEqual([response.status, body.trending, body.recent.length], [200, [], 12]);
});

test('/api/explore answers 503 only when nothing can be read', async () => {
  catalogDown = true;
  rpc.explore_home = { data: community(4), error: null };
  const partial = await (await home).GET();
  assert.deepEqual([partial.status, (await partial.json()).recent], [200, []]);
  rpc = {};
  assert.equal((await (await home).GET()).status, 503);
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
