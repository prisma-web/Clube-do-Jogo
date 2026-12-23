import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const seen = { searches: [] as string[], sessions: [] as string[] };
let claims: { sub: string } | null = { sub: 'member-1' };

mock.module('next/cache', { exports: { unstable_cache: (read: () => Promise<unknown>) => read } });
mock.module('../../apps/web/src/lib/supabase/server', {
  exports: {
    createClient: async () => { seen.sessions.push('request'); return {}; },
    createVisitorClient: () => { seen.sessions.push('visitor'); return {}; },
    getRequestClaims: async () => claims,
  },
});
mock.module('../../apps/web/src/lib/catalog', {
  exports: { catalog: { search: async (query: string) => { seen.searches.push(query); return []; } } },
});
mock.module('../../apps/web/src/lib/catalog-projection', { exports: { projectCatalogGames: async () => [] } });

const games = import('../../apps/web/src/app/api/search/route');
const platforms = import('../../apps/web/src/app/api/platforms/search/route');
const discover = import('../../apps/web/src/app/api/discover/route');

beforeEach(() => {
  seen.searches = [];
  claims = { sub: 'member-1' };
});

const call = (path: string, q?: string) => {
  const url = new URL(`https://clube.test${path}`);
  if (q !== undefined) url.search = `?q=${q}`;
  return new Request(url);
};

test('/api/search looks up the trimmed, single-spaced query', async () => {
  const { GET } = await games;
  const cases: Array<[string, string]> = [['hades', 'hades'], ['%20hades%20', 'hades'], ['+hades+', 'hades'], ['%20%20Hades+++II%09', 'Hades II']];
  for (const [q, expected] of cases) {
    seen.searches = [];
    const response = await GET(call('/api/search', q));
    assert.equal(response.status, 200, q);
    assert.deepEqual(seen.searches, [expected], q);
  }
});

test('/api/search rejects missing, blank and padded one-letter queries before touching the catalog', async () => {
  const { GET } = await games;
  for (const q of [undefined, '', '%20%20', '+++', '%09%0A', '+a+']) {
    const response = await GET(call('/api/search', q));
    assert.equal(response.status, 400, String(q));
    assert.equal((await response.json()).error, 'Busque entre 2 e 120 caracteres.');
  }
  assert.deepEqual(seen.searches, []);
});

test('a padded query from a signed-out visitor reads the public catalog', async () => {
  const { GET } = await games;
  claims = null;
  assert.equal((await GET(call('/api/search', '%20hades%20'))).status, 200);
  assert.deepEqual(seen.searches, ['hades']);
});

test('a catalog page is shared by the CDN only when a visitor reads it on the anonymous address', async () => {
  const read = async (path: string, headers: Record<string, string> = {}) => {
    const route = path.startsWith('/api/search') ? (await games).GET : (await discover).GET;
    seen.sessions = [];
    return (await route(new Request(`https://clube.test${path}`, { headers }))).headers.get('cache-control');
  };
  const session = { cookie: 'sb-abcd-auth-token=base64-eyJhY2Nlc3NfdG9rZW4iOiJtZW1iZXIifQ' };
  for (const path of ['/api/search?q=hades', '/api/discover?source=rated']) {
    claims = null;
    assert.equal(await read(`${path}&anonymous=1`), 'public, s-maxage=120, stale-while-revalidate=600', path);
    assert.ok(!seen.sessions.includes('request'), `${path} shares a copy read with no member session`);
    assert.equal(await read(path), 'private, no-store', path);
    for (const headers of [session, { authorization: 'Bearer member-token' }]) {
      claims = { sub: 'member-1' };
      assert.equal(await read(`${path}&anonymous=1`, headers), 'private, no-store', `${path} for a member`);
      claims = null;
      assert.equal(await read(`${path}&anonymous=1`, headers), 'private, no-store', `${path} when the session cannot be verified`);
    }
  }
});

test('/api/platforms/search matches the trimmed, single-spaced query', async () => {
  const { GET } = await platforms;
  for (const q of ['switch', '%20switch%20', '+++Nintendo++Switch+']) {
    const names = ((await (await GET(call('/api/platforms/search', q))).json()) as Array<{ name: string }>).map(platform => platform.name);
    assert.ok(names.includes('Nintendo Switch'), q);
  }
});
