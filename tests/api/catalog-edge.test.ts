import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, mock, test } from 'node:test';

process.env.NODE_ENV = 'production';

const ORIGIN = 'https://clube.test';
const PUBLIC_GAME = '0f6a3c1e-8b2d-4c5e-9a7f-1b2c3d4e5f60';
const MEMBER_GAME = '3f6a3c1e-8b2d-4c5e-9a7f-1b2c3d4e5f63';
const CLUB_GAME = '1f6a3c1e-8b2d-4c5e-9a7f-1b2c3d4e5f61';
const MISSING_GAME = '2f6a3c1e-8b2d-4c5e-9a7f-1b2c3d4e5f62';
const MEMBER = { sub: 'member-1' };
const NEXT_VARY = 'rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch';

const games = [
  { id: PUBLIC_GAME, title: 'Hades', custom_club_id: null, created_by: 'member-secret', merged_into: null, winner_month: '2026-01' },
  { id: MEMBER_GAME, title: 'Celeste', custom_club_id: null, created_by: 'member-secret', merged_into: null, winner_month: '2026-02' },
  { id: CLUB_GAME, title: 'Club Only', custom_club_id: 'club-1', created_by: 'member-secret', merged_into: null, winner_month: null },
];
const session: { member: boolean; refreshCookie: boolean } = { member: false, refreshCookie: false };
const origin: Array<{ path: string; cookie: string | null; authorization: string | null }> = [];

function visitorTable(table: string) {
  assert.equal(table, 'games');
  const filters: Array<(row: Record<string, unknown>) => boolean> = [];
  let columns: string[] = [];
  const query = {
    select(list: string) {
      columns = list.split(',');
      return query;
    },
    eq(column: string, value: unknown) {
      filters.push((row) => row[column] === value);
      return query;
    },
    is(column: string, value: unknown) {
      filters.push((row) => row[column] === value);
      return query;
    },
    async maybeSingle() {
      const row = games.find((game) => game.custom_club_id === null && filters.every((keep) => keep(game)));
      return { data: row ? Object.fromEntries(columns.filter((column) => column in row).map((column) => [column, row[column as keyof typeof row]])) : null, error: null };
    },
  };
  return query;
}

mock.module('next/cache', { exports: { unstable_cache: (read: () => Promise<unknown>) => read } });
mock.module('@supabase/ssr', {
  exports: {
    createServerClient: (_url: string, _key: string, options?: { cookies?: { setAll?: (values: Array<{ name: string; value: string; options?: Record<string, unknown> }>) => void } }) => ({
      auth: {
        getClaims: async () => {
          if (session.refreshCookie) {
            options?.cookies?.setAll?.([
              { name: 'sb-abcd-auth-token', value: 'refreshed-secret-jwt', options: { path: '/', httpOnly: true } },
            ]);
          }
          return { data: session.member ? { claims: MEMBER } : null, error: null };
        },
      },
    }),
  },
});
mock.module('@supabase/supabase-js', {
  exports: { createClient: () => ({ auth: { getClaims: async () => ({ data: session.member ? { claims: MEMBER } : null, error: null }) } }) },
});
mock.module('../../apps/web/src/lib/rate-limit', {
  exports: { anonymousGate: async () => 'ok', apiGate: async () => 'ok', apiGateLimit: () => null },
});
mock.module('../../apps/web/src/lib/supabase/server', {
  exports: {
    createClient: async () => ({}),
    createVisitorClient: () => ({ from: visitorTable }),
    getRequestClaims: async () => (session.member ? MEMBER : null),
  },
});
mock.module('../../apps/web/src/lib/catalog', {
  exports: { catalog: { search: async (query: string) => games.filter((game) => game.title.toLowerCase().includes(query.toLowerCase())) } },
});
mock.module('../../apps/web/src/lib/catalog-projection', {
  exports: { projectCatalogEntries: async (found: typeof games) => found.filter((game) => game.custom_club_id === null).map((game) => ({ source: game, game })) },
});

const { NextRequest } = await import('next/server');
const { proxy } = await import('../../apps/web/src/proxy');
const discover = await import('../../apps/web/src/app/api/discover/route');
const search = await import('../../apps/web/src/app/api/search/route');
const catalogGame = await import('../../apps/web/src/app/api/catalog/games/[id]/route');
const { API, startCatalogWorker } = await import('../../apps/cf-api/test/catalog-worker');

async function route(request: Request) {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/discover') return discover.GET(request);
  if (pathname === '/api/search') return search.GET(request);
  const game = /^\/api\/catalog\/games\/([^/]+)$/.exec(pathname);
  if (game) return catalogGame.GET(request, { params: Promise.resolve({ id: game[1] }) });
  return Response.json({ error: 'not found' }, { status: 404 });
}

async function site(request: Request): Promise<Response> {
  const credentialed = request.headers.has('authorization') || (request.headers.get('cookie') ?? '').includes('sb-');
  session.member = credentialed;
  const url = new URL(request.url);
  origin.push({ path: `${url.pathname}${url.search}`, cookie: request.headers.get('cookie'), authorization: request.headers.get('authorization') });
  const gate = await proxy(new NextRequest(request.url, { headers: request.headers }));
  const rewrite = gate.headers.get('x-middleware-rewrite');
  if (!rewrite && !gate.headers.has('x-middleware-next')) return gate;
  const response = await route(new Request(rewrite ?? request.url, { headers: request.headers }));
  response.headers.append('vary', NEXT_VARY);
  for (const cookie of gate.headers.getSetCookie()) response.headers.append('set-cookie', cookie);
  return response;
}

describe('catalog edge cache in front of the production site', () => {
  const worker = startCatalogWorker((request) => {
    assert.equal(new URL(request.url).origin, ORIGIN);
    return site(request);
  }, { catalogOrigin: ORIGIN, anonLimit: 10_000 });
  let client = 0;

  const read = async (path: string, headers: Record<string, string> = {}) => {
    client += 1;
    const response = await worker.dispatchFetch(`${API}${path}`, { headers: { 'cf-connecting-ip': `203.0.113.${client}`, ...headers } });
    const body = await response.text();
    return { status: response.status, cache: response.headers.get('x-catalog-cache'), cacheControl: response.headers.get('cache-control'), body };
  };

  before(async () => {
    await worker.ready;
  });
  after(async () => {
    await worker.dispose();
  });
  beforeEach(() => {
    origin.length = 0;
    session.refreshCookie = false;
  });

  for (const [label, path, upstream, expected] of [
    ['discover', '/v1/catalog/discover?source=rated&q=hades', '/api/discover?anonymous=1&q=hades&source=rated',
      { items: [{ game: { id: PUBLIC_GAME, title: 'Hades', custom_club_id: null } }], hasMore: false }],
    ['search', '/v1/catalog/search?q=hades', '/api/search?anonymous=1&q=hades', [{ id: PUBLIC_GAME, title: 'Hades', custom_club_id: null }]],
    ['a game', `/v1/catalog/games/${PUBLIC_GAME.toUpperCase()}`, `/api/catalog/games/${PUBLIC_GAME}?anonymous=1`, { id: PUBLIC_GAME, title: 'Hades', custom_club_id: null }],
  ] as const) {
    test(`${label}: the first read reaches the real handler as a visitor, the second comes from the edge`, async () => {
      const first = await read(path);
      assert.equal(first.status, 200, first.body);
      assert.equal(first.cache, 'MISS');
      assert.match(first.cacheControl ?? '', /^public, s-maxage=\d+, stale-while-revalidate=\d+$/);
      assert.deepEqual(JSON.parse(first.body), expected);
      const second = await read(path);
      assert.equal(second.status, 200);
      assert.equal(second.cache, 'HIT');
      assert.equal(second.body, first.body);
      assert.deepEqual(origin, [{ path: upstream, cookie: null, authorization: null }]);
    });
  }

  test('a signed-in read is answered with the public copy and never stores member fields', async () => {
    const member = { cookie: 'sb-abcd-auth-token=base64-eyJhY2Nlc3NfdG9rZW4iOiJtZW1iZXIifQ', authorization: 'Bearer member-token' };
    const direct = await site(new Request(`${ORIGIN}/api/search?q=hades`, { headers: member }));
    assert.equal(direct.headers.get('cache-control'), 'private, no-store');
    assert.doesNotMatch(await direct.text(), /member-secret|winner_month|merged_into/);
    origin.length = 0;

    for (const path of ['/v1/catalog/discover?source=recent&q=celeste', '/v1/catalog/search?q=celeste', `/v1/catalog/games/${MEMBER_GAME}`]) {
      const signedIn = await read(path, member);
      assert.equal(signedIn.status, 200, `${path} ${signedIn.body}`);
      assert.equal(signedIn.cache, 'MISS', path);
      assert.match(signedIn.body, /Celeste/, path);
      assert.doesNotMatch(signedIn.body, /member-secret|winner_month|merged_into/, path);
      const visitor = await read(path);
      assert.equal(visitor.cache, 'HIT', path);
      assert.equal(visitor.body, signedIn.body, path);
    }
    assert.equal(origin.length, 3);
    assert.ok(origin.every((call) => call.cookie === null && call.authorization === null));
  });

  test('a direct credentialed game read stays private even when proxy refreshes cookies', async () => {
    session.refreshCookie = true;
    for (const url of [
      `${ORIGIN}/api/catalog/games/${PUBLIC_GAME}`,
      `${ORIGIN}/api/catalog/games/${PUBLIC_GAME}?anonymous=1`,
    ]) {
      const response = await site(new Request(url, { headers: { cookie: 'sb-abcd-auth-token=expiring-jwt' } }));
      assert.equal(response.status, 200, url);
      assert.equal(response.headers.get('cache-control'), 'private, no-store', url);
      assert.ok(response.headers.getSetCookie().some((cookie) => cookie.includes('refreshed-secret-jwt')), url);
    }
  });

  test('a club game and an unknown game are never cached', async () => {
    for (const game of [CLUB_GAME, MISSING_GAME]) {
      for (let round = 0; round < 2; round += 1) {
        const result = await read(`/v1/catalog/games/${game}`);
        assert.equal(result.status, 404, game);
        assert.equal(result.cache, 'BYPASS', game);
        assert.doesNotMatch(result.body, /Club Only/);
      }
    }
    assert.equal(origin.length, 4);
  });
});
