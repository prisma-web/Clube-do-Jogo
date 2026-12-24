import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { NextRequest } from 'next/server';

const GAME = '0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11';
const gates: unknown[] = [];
let gateReply = 'ok';
let member = 'member';

mock.module('@supabase/ssr', {
  exports: {
    createServerClient: () => ({
      auth: { getClaims: async () => ({ data: { claims: { sub: member } }, error: null }) },
      rpc: async (name: string, args: unknown) => {
        gates.push([name, args]);
        return { data: gateReply, error: null };
      },
    }),
  },
});

const { proxy } = await import('../../apps/web/src/proxy');
const { apiGate, apiGateLimit, INSTANCE_READ_LIMIT } = await import('../../apps/web/src/lib/rate-limit');

function call(method: string, path: string) {
  return proxy(new NextRequest(`http://localhost${path}`, { method }));
}

let members = 0;

beforeEach(() => {
  gates.length = 0;
  gateReply = 'ok';
  member = `member-${++members}`;
});

test('signed-in catalog reads check the session without spending a rate-limit write', async () => {
  for (const path of ['/api/search?q=hades', '/api/search/all', '/api/discover', '/api/explore', `/api/games/${GAME}`, '/api/platforms/search', '/api/goty/search-games', '/api/catalog/requests', `/api/catalog/games/${GAME}`]) {
    gates.length = 0;
    const response = await call('GET', path);
    assert.equal(response.status, 200, path);
    assert.deepEqual(gates, [['api_gate', { bucket_name: null }]], path);
  }
});

test('an unassured or revoked session is still refused on a read that skips the rate limit', async () => {
  gateReply = 'unassured';
  assert.equal((await call('GET', '/api/search?q=hades')).status, 403);
  gateReply = 'unauthenticated';
  assert.equal((await call('GET', '/api/discover')).status, 401);
  assert.deepEqual(gates, [['api_gate', { bucket_name: null }], ['api_gate', { bucket_name: null }]]);
});

test('a member who floods catalog reads gets 429 from this instance without a rate-limit write', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  for (let read = 0; read < INSTANCE_READ_LIMIT; read++)
    assert.equal((await call('GET', `/api/games/${GAME}`)).status, 200, `read ${read}`);
  const limited = await call('GET', '/api/search?q=hades');
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('Retry-After'), '60');
  assert.ok(gates.every(gate => JSON.stringify(gate) === JSON.stringify(['api_gate', { bucket_name: null }])));
  const flooder = member;
  member = 'someone-else';
  assert.equal((await call('GET', '/api/discover')).status, 200, 'another member keeps reading');
  member = flooder;
  t.mock.timers.tick(60_000);
  assert.equal((await call('GET', '/api/discover')).status, 200, 'the window slides');
});

test('the instance limit forgets the least recent members once it holds too many', async () => {
  const db = { rpc: async () => ({ data: 'ok', error: null }) } as unknown as Parameters<typeof apiGate>[0];
  for (let read = 0; read < INSTANCE_READ_LIMIT; read++) await apiGate(db, 'instance', 'oldest');
  assert.equal(await apiGate(db, 'instance', 'oldest'), 'limited');
  for (let other = 0; other < 10_000; other++) await apiGate(db, 'instance', `other-${other}`);
  assert.equal(await apiGate(db, 'instance', 'oldest'), 'ok');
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
    ['GET', `/api/games/${GAME}/mugshots`, 'catalog'],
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

test('only a GET or HEAD of a catalog read moves to the instance limit', () => {
  assert.equal(apiGateLimit('HEAD', '/api/discover'), 'instance');
  for (const section of ['lists', 'people']) assert.equal(apiGateLimit('GET', `/api/explore/${section}`), 'instance', section);
  assert.equal(apiGateLimit('GET', '/api/lists/1'), 'instance');
  for (const page of ['', '/diary', '/people']) assert.equal(apiGateLimit('GET', `/api/profiles/1${page}`), 'instance', page);
  assert.equal(apiGateLimit('OPTIONS', '/api/discover'), 'catalog');
  assert.equal(apiGateLimit('GET', `/api/games/${GAME}/mugshots`), 'catalog');
  assert.equal(apiGateLimit('GET', '/api/goty/search-games/extra'), 'catalog');
  assert.equal(apiGateLimit('GET', '/api/catalog/requests/other'), 'catalog');
  assert.equal(apiGateLimit('GET', '/api/local-catalog'), 'catalog');
});
