import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { createDataCache } from '../fixtures/data-cache';

process.env.NEXT_PUBLIC_CF_API_URL = 'https://api.clube.test';
process.env.NEXT_PUBLIC_NEON_DATA_API_URL = 'https://neon.test/neondb/rest/v1';

const ANA = 'ana-0001';
const BIA = 'bia-0002';
const CREATOR = 'person-who-added-the-game';
const MINUTE = 60_000;
const PRIVATE = 'private, no-store';
const CATALOG_ROUTES = [
  '/api/discover?source=recent',
  '/api/discover?source=recent&offset=2&limit=2',
  '/api/discover?source=announced',
  '/api/search?q=jogo',
  '/api/search/all?q=jogo',
  '/api/explore',
];

const cache = createDataCache();
let reader: string | null = null;
let listed: number[] = [];
let catalogDown = false;
let unmapped: string[] = [];
let projectionDown = false;
let cover: string | null = null;
let searches = 0;
let searchedText = '';
let projections: string[][] = [];
let serviceReads: string[] = [];
let sessionReadsWhileFilling: string[] = [];

const gameId = (n: number) => `game-${n}`;
const catalogGame = (n: number) => ({
  id: gameId(n), title: `Jogo ${n}`, aliases: [], description: `Sinopse ${n}`, release_year: 2026, release_date: '2026-12-10', duration_hours: 10, average_rating: 80,
  genres: [], platforms: [], image_url: null, screenshot_urls: [], trailer_url: null, revision: 1, announced_at: '2026-12-10', announced_source: 'wikidata-p6949', details: { internal: 'evidence' },
});
const clubGame = (n: number) => ({ ...catalogGame(n), details: undefined, custom_club_id: null, created_at: '2026-12-01T00:00:00Z', created_by: CREATOR, merged_into: null, merged_at: null, winner_month: '2026-11' });
const rows = (values: unknown[]) => ({ data: values, error: null });

function client(name: string) {
  const track = (what: string) => {
    if (name === 'service') serviceReads.push(what);
    else if (cache.filling()) sessionReadsWhileFilling.push(`${name} ${what}`);
  };
  const own = (kind: string) => ({ id: `${kind}-of-${name}`, title: `${kind} de ${name}` });
  const tables: Record<string, unknown[]> = {
    club_memberships: [{ user_id: ANA, club_id: 'club' }, { user_id: BIA, club_id: 'club' }],
    backlogs: [{ created_at: '2026-12-02', user_id: name === ANA ? BIA : ANA, games: { ...clubGame(90), title: `estante vista por ${name}` } }],
    favorite_games: [],
    votes: [{ created_at: '2026-12-02', user_id: name, games: { ...clubGame(91), title: `voto visto por ${name}` } }],
    profiles: [{ id: ANA, name: 'Ana' }, { id: BIA, name: 'Bia' }],
    games: [0, 1, 2, 3].map((n) => ({ ...clubGame(n), image_url: cover })),
  };
  return {
    rpc: async (rpc: string, args?: { payloads: Array<{ id: string }> }) => {
      track(rpc);
      if (rpc === 'project_catalog_games') {
        assert.equal(name, 'service');
        if (projectionDown) return { data: null, error: { message: 'projection down' } };
        projections.push(args!.payloads.map(({ id }) => id));
        return rows(args!.payloads.map(({ id }) => ({ catalog_id: id, game: unmapped.includes(id) ? null : clubGame(Number(id.slice(5))) })));
      }
      if (rpc === 'explore_home')
        return { data: { posts: [own('post')], reviews: [own('review'), own('review')], lists: [own('list'), own('list')], people: [own('person'), own('person')], trending: [0, 1, 2, 3].map((n) => ({ game: { id: gameId(n), title: `Jogo ${n}` }, people: 2 })) }, error: null };
      return { data: { items: [own(rpc)], has_more: false }, error: null };
    },
    from: (table: string) => {
      track(table);
      const query: Record<string, unknown> = { then: (resolve: (value: unknown) => void) => resolve(rows(tables[table])) };
      for (const step of ['select', 'eq', 'in', 'is', 'order', 'limit']) query[step] = () => query;
      query.maybeSingle = async () => ({ data: tables[table][0], error: null });
      return query;
    },
  };
}

mock.module('next/cache', { exports: { unstable_cache: cache.unstable_cache } });
mock.module('../../apps/web/src/lib/supabase/server', {
  exports: {
    createClient: async () => client(reader ?? 'visitor'),
    createVisitorClient: () => client('visitor'),
    getRequestClaims: async () => (reader ? { sub: reader } : null),
  },
});
mock.module('../../apps/web/src/lib/supabase/admin', { exports: { createAdminClient: () => client('service') } });
mock.module('../../apps/web/src/lib/visitor-community', {
  exports: { readVisitorHome: async () => null, searchVisitorLists: async () => ({ items: [], hasMore: false }), searchVisitorPeople: async () => ({ items: [], hasMore: false }) },
});
mock.module('../../apps/web/src/lib/catalog', {
  exports: {
    catalog: {
      search: async (query: string, { offset = 0, limit = 24 }: { offset?: number; limit?: number } = {}) => {
        if (catalogDown) throw new Error('catalog down');
        searches += 1;
        searchedText = query;
        return listed.slice(offset, offset + limit).map(catalogGame);
      },
      get: async () => null,
    },
    productionLinks: async () => [],
  },
});
const errors = mock.method(console, 'error', () => undefined);

const [discover, search, searchAll, explore] = await Promise.all([
  import('../../apps/web/src/app/api/discover/route'),
  import('../../apps/web/src/app/api/search/route'),
  import('../../apps/web/src/app/api/search/all/route'),
  import('../../apps/web/src/app/api/explore/route'),
]);
const handlers: Record<string, (request: Request) => Promise<Response>> = {
  '/api/discover': discover.GET, '/api/search': search.GET, '/api/search/all': searchAll.GET, '/api/explore': explore.GET,
};

async function read(path: string, as: string | null) {
  reader = as;
  const url = new URL(path, 'https://clube.test');
  if (!as) url.searchParams.set('anonymous', '1');
  const response = await handlers[url.pathname](new Request(url, { headers: as ? { authorization: `Bearer ${as}` } : {} }));
  const text = await response.text();
  await cache.settle();
  return { status: response.status, cacheControl: response.headers.get('cache-control'), text };
}
const shows = ({ text }: { text: string }, n: number) => text.includes(`"${gameId(n)}"`);

let now = Date.UTC(2026, 11, 22, 12);
mock.timers.enable({ apis: ['Date'], now });
const wait = (ms: number) => mock.timers.setTime((now += ms));

beforeEach(() => {
  cache.entries.clear();
  listed = [0, 1, 2, 3, 4, 5];
  catalogDown = false;
  unmapped = [];
  projectionDown = false;
  cover = 'https://media.test/cover.webp';
  searches = 0;
  projections = [];
  serviceReads = [];
  sessionReadsWhileFilling = [];
  errors.mock.resetCalls();
});

test('nothing one member reads reaches another member, a visitor or the shared cache', async () => {
  const club = ['/api/discover?source=friends&club_id=club', '/api/discover?source=ranking&club_id=club'];
  for (const path of [...CATALOG_ROUTES, ...club]) {
    const [ana, bia, visitor] = [await read(path, ANA), await read(path, BIA), await read(path, null)];
    assert.deepEqual([ana.status, bia.status], [200, 200], path);
    assert.deepEqual([ana.cacheControl, bia.cacheControl], [PRIVATE, PRIVATE], path);
    assert.ok(!bia.text.includes(`de ${ANA}`) && !bia.text.includes(`por ${ANA}`), `${path}: Bia read something of Ana`);
    for (const member of [ANA, BIA]) assert.ok(!visitor.text.includes(member), `${path}: a visitor read something of ${member}`);
    if (club.includes(path)) assert.equal(visitor.status, 401, path);
  }
  assert.ok(cache.entries.size > 0);
  for (const [key, { body }] of cache.entries)
    for (const secret of [ANA, BIA, CREATOR, 'created_by', 'winner_month', 'evidence'])
      assert.ok(!key.includes(secret) && !body.includes(secret), `${secret} is in the shared entry ${key}`);
  assert.deepEqual(sessionReadsWhileFilling.filter((call) => /project|games$/.test(call)), [], 'shared entries are filled without a session');
});

test('the second member reads the same catalog without searching or projecting again', async () => {
  for (const path of ['/api/discover?source=recent', '/api/discover?source=announced']) {
    const first = await read(path, ANA);
    const [searched, projected] = [searches, projections.length];
    const second = await read(path, BIA);
    assert.equal(second.text, first.text, path);
    assert.deepEqual([searches, projections.length], [searched, projected], path);
    assert.ok(first.text.includes('"release_date":"2026-12-10"'), 'a member keeps the release date');
  }
});

test('a text search by a member reads the catalog every time and keeps no copy', async () => {
  for (const path of ['/api/search?q=jogo', '/api/search/all?q=jogo', '/api/discover?source=recent&q=jogo']) {
    listed = [0, 1, 2, 3];
    assert.ok(shows(await read(path, ANA), 3), path);
    listed = [0, 1, 7];
    const before = searches;
    const next = await read(path, BIA);
    assert.ok(!shows(next, 3) && shows(next, 7), path);
    assert.equal(searches, before + 1, path);
    assert.equal(searchedText, 'jogo', path);
    assert.deepEqual(projections.at(-1), listed.map(gameId), path);
    assert.equal(cache.entries.size, 0, path);
    for (const field of ['created_by', 'winner_month', 'evidence']) assert.ok(!next.text.includes(field), `${path}: ${field}`);
    assert.ok(next.text.includes('"release_date":"2026-12-10"'), path);
  }
});

test('different pages, sorts, filters and queries never share an entry', async () => {
  const paths = ['source=recent', 'source=rated', 'source=recent&offset=2', 'source=recent&limit=2', 'source=recent&year=2026', 'source=recent&platform=6', 'source=recent&genre=12', 'source=recent&q=a', 'source=recent&q=b'];
  for (const [n, query] of paths.entries()) {
    await read(`/api/discover?${query}`, ANA);
    assert.equal(searches, n + 1, query);
  }
});

test('a game is written to the club database before any member sees it', async () => {
  await read('/api/discover?source=recent', ANA);
  assert.deepEqual(projections, [[0, 1, 2, 3, 4, 5].map(gameId)]);
  listed = [7, 0, 1];
  wait(13 * MINUTE);
  assert.ok(shows(await read('/api/discover?source=recent', BIA), 7));
  assert.ok(projections.flat().includes(gameId(7)));
});

test('a member waits for the catalog only when the copy is older than twelve minutes', async () => {
  await read('/api/discover?source=recent', ANA);
  listed = [7, 0];
  wait(MINUTE);
  assert.ok(!shows(await read('/api/discover?source=recent', ANA), 7), 'a fresh copy is reused');
  assert.equal(searches, 1);
  wait(10 * MINUTE);
  assert.ok(!shows(await read('/api/discover?source=recent', ANA), 7), 'a copy past its freshness is served while it is refreshed');
  assert.equal(searches, 2);
  assert.ok(shows(await read('/api/discover?source=recent', BIA), 7));
  assert.equal(searches, 2);
});

test('a game taken down leaves a visitor and any text search at once, and the lists of a member within twelve minutes, with one search', async () => {
  const [list, search] = ['/api/discover?source=recent', '/api/search?q=jogo'];
  for (const path of [list, search]) for (const reader of [ANA, null]) assert.ok(shows(await read(path, reader), 3));
  listed = [0, 1, 2];
  assert.ok(!shows(await read(list, null), 3));
  for (const reader of [ANA, null]) assert.ok(!shows(await read(search, reader), 3));
  wait(12 * MINUTE + 1);
  const before = searches;
  assert.ok(!shows(await read(list, ANA), 3));
  assert.equal(searches, before + 1, 'the foreground read and the refresh share one search');
});

test('a visitor never fills or reads the copy members share', async () => {
  for (const path of CATALOG_ROUTES) await read(path, null);
  assert.deepEqual([...cache.entries.keys()].filter((key) => key.startsWith('catalog-search') || key.startsWith('catalog-member')), []);
  assert.deepEqual(projections, [], 'a visitor writes no game');
  await read('/api/discover?source=recent', ANA);
  const before = searches;
  const visitor = await read('/api/discover?source=recent', null);
  assert.equal(searches, before + 1);
  assert.ok(!visitor.text.includes('release_date'));
});

test('a failed read is not kept', async () => {
  catalogDown = true;
  assert.equal((await read('/api/discover?source=recent', ANA)).status, 503);
  assert.equal(cache.entries.size, 0);
  catalogDown = false;
  assert.equal((await read('/api/discover?source=recent', ANA)).status, 200);
});

test('a game that could not be written comes back as soon as it can, and only it is tried again', async () => {
  const path = '/api/discover?source=recent';
  unmapped = [gameId(1)];
  const during = await read(path, ANA);
  assert.equal(during.status, 200);
  assert.ok(!shows(during, 1) && shows(during, 0));

  unmapped = [];
  projections = [];
  const after = await read(path, BIA);
  assert.deepEqual(JSON.parse(after.text).items.map(({ game }: { game: { id: string } }) => game.id), listed.map(gameId));
  assert.deepEqual(projections, [[gameId(1)]]);
});

test('a failed retry keeps the games the copy already has, and an empty copy still fails', async () => {
  const path = '/api/discover?source=recent';
  unmapped = [gameId(1)];
  await read(path, ANA);
  projectionDown = true;
  const partial = await read(path, BIA);
  assert.equal(partial.status, 200);
  assert.ok(shows(partial, 0) && !shows(partial, 1));

  projectionDown = false;
  cache.entries.clear();
  unmapped = listed.map(gameId);
  await read(path, ANA);
  projectionDown = true;
  assert.equal((await read(path, BIA)).status, 503);
});

test('the ranked games of the home are read once, by the service, with public columns', async () => {
  const home = JSON.parse((await read('/api/explore', ANA)).text);
  assert.equal(home.featured.id, gameId(0));
  assert.ok(!('created_by' in home.featured));
  await read('/api/explore', BIA);
  assert.equal(serviceReads.filter((call) => call === 'games').length, 1);
});

test('an image taken down leaves the featured game within twelve minutes', async () => {
  const featured = async (as: string) => JSON.parse((await read('/api/explore', as)).text).featured.image_url;
  assert.equal(await featured(ANA), 'https://media.test/cover.webp');
  cover = null;
  wait(12 * MINUTE + 1000);
  assert.equal(await featured(BIA), null);
});

test('every copy belongs to the club database it was read from', async () => {
  for (const path of CATALOG_ROUTES) await read(path, ANA);
  assert.ok(cache.entries.size > 0);
  for (const key of cache.entries.keys()) assert.ok(key.includes('https://neon.test'), key);
});
