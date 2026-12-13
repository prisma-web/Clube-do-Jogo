import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { NextRequest } from 'next/server';

const GAME = '0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11';
const gates: unknown[] = [];
let gateReply = 'ok';

mock.module('@supabase/ssr', {
  exports: {
    createServerClient: () => ({
      auth: { getClaims: async () => ({ data: { claims: { sub: 'member' } }, error: null }) },
      rpc: async (name: string, args: unknown) => {
        gates.push([name, args]);
        return { data: gateReply, error: null };
      },
    }),
  },
});

const { proxy } = await import('../../apps/web/src/proxy');
const { apiGateBucket } = await import('../../apps/web/src/lib/rate-limit');

function call(method: string, path: string) {
  return proxy(new NextRequest(`http://localhost${path}`, { method }));
}

beforeEach(() => {
  gates.length = 0;
  gateReply = 'ok';
});

test('signed-in catalog reads check the session without spending a rate-limit write', async () => {
  for (const path of ['/api/search?q=hades', '/api/search/all', '/api/discover', '/api/explore', `/api/games/${GAME}`, `/api/games/${GAME}/mugshots`, '/api/platforms/search', '/api/goty/search-games', '/api/catalog/requests']) {
    gates.length = 0;
    const response = await call('GET', path);
    assert.equal(response.status, 200, path);
    assert.deepEqual(gates, [['api_gate', { bucket_name: null }]], path);
  }
});

test('an unassured session is still refused on a read that skips the rate limit', async () => {
  gateReply = 'unassured';
  const response = await call('GET', '/api/search?q=hades');
  assert.equal(response.status, 403);
  assert.deepEqual(gates, [['api_gate', { bucket_name: null }]]);
});

test('writes and sensitive reads keep their rate-limit bucket', async () => {
  const cases: Array<[string, string, string]> = [
    ['POST', '/api/catalog/requests', 'catalog'],
    ['POST', '/api/goty/resolve-covers', 'catalog'],
    ['POST', '/api/push/subscribe/status', 'push'],
    ['POST', '/api/push/voting-threshold', 'push'],
    ['POST', '/api/clubs/abc/invites', 'invite'],
    ['POST', '/api/clubs/abc/picture', 'notes'],
    ['POST', '/api/media/avatar', 'notes'],
    ['POST', '/api/billing/checkout', 'checkout'],
    ['GET', '/api/billing/products', 'checkout'],
    ['GET', '/api/account/export', 'catalog'],
    ['DELETE', '/api/push/native-installations', 'push'],
  ];
  for (const [method, path, bucket] of cases) {
    gates.length = 0;
    await call(method, path);
    assert.deepEqual(gates, [['api_gate', { bucket_name: bucket }]], `${method} ${path}`);
  }
});

test('a rate-limited write is answered with 429', async () => {
  gateReply = 'limited';
  assert.equal((await call('POST', '/api/catalog/requests')).status, 429);
});

test('only a GET or HEAD of a catalog read skips the bucket', () => {
  assert.equal(apiGateBucket('HEAD', '/api/discover'), null);
  assert.equal(apiGateBucket('OPTIONS', '/api/discover'), 'catalog');
  assert.equal(apiGateBucket('GET', '/api/goty/search-games/extra'), 'catalog');
  assert.equal(apiGateBucket('GET', '/api/catalog/requests/other'), 'catalog');
  assert.equal(apiGateBucket('GET', '/api/local-catalog'), 'catalog');
});
