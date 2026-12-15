import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, beforeEach, mock, test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { NextRequest } from 'next/server';
import { issueAccessToken, signingKeys } from '../../apps/cf-api/src/auth/tokens';
import type { Env } from '../../apps/cf-api/src/env';

type Hit = { method: string; path: string; authorization: string | null; body: unknown };
type Reply = { status: number; body: unknown };

async function fake(reply: (path: string) => Reply) {
  const hits: Hit[] = [];
  const read = async (request: IncomingMessage) => {
    let text = '';
    for await (const chunk of request) text += chunk;
    return text ? JSON.parse(text) : null;
  };
  const server = createServer(async (request, response) => {
    const path = request.url ?? '/';
    hits.push({ method: request.method ?? '', path, authorization: request.headers.authorization ?? null, body: await read(request) });
    const { status, body } = reply(path);
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return { hits, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function signingKey(kid: string) {
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  return JSON.stringify({ ...(await exportJWK(privateKey)), kid, alg: 'ES256' });
}

const SERVICE_TOKEN = 'service-token';
const PERSON = { userId: '11111111-1111-4111-8111-111111111111', email: 'ana@example.com', sessionId: '22222222-2222-4222-8222-222222222222' };
const GAME_PATH = '/api/search?q=hades';

let jwks: Reply = { status: 503, body: {} };
let rpc: Record<string, Reply> = {};
const worker = await fake(() => jwks);
const neon = await fake((path) => rpc[path.replace('/neondb/rest/v1/rpc/', '')] ?? { status: 404, body: { code: 'PGRST202', message: 'missing' } });
const supabase = await fake(() => ({ status: 500, body: {} }));

process.env.NEXT_PUBLIC_CF_API_URL = `${worker.url}/`;
process.env.NEXT_PUBLIC_NEON_DATA_API_URL = `${neon.url}/neondb/rest/v1`;
process.env.NEXT_PUBLIC_SUPABASE_URL = supabase.url;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'supabase-service-key';

let routeHeaders = new Headers();
mock.module('next/headers', { exports: { headers: async () => routeHeaders, cookies: async () => ({ getAll: () => [], set() {} }) } });

const { proxy } = await import('../../apps/web/src/proxy');
const { requestUserId } = await import('../../apps/web/src/lib/request-user');
const { createClient, getRequestClaims } = await import('../../apps/web/src/lib/supabase/server');

const env = { JWT_SIGNING_KEY: await signingKey('worker-key'), JWT_ISSUER: worker.url, JWT_AUDIENCE: 'authenticated' } as Env;
const published = { status: 200, body: (await signingKeys(env)).jwks };
const seconds = () => Math.floor(Date.now() / 1000);
const workerToken = (overrides: Partial<Env> = {}, issuedAt = seconds()) => issueAccessToken({ ...env, ...overrides }, PERSON, issuedAt);

async function signed(claims: Record<string, unknown>, { expires = true } = {}) {
  const { privateKey } = await signingKeys(env);
  const token = new SignJWT({ role: 'authenticated', sub: PERSON.userId, sid: PERSON.sessionId, ...claims })
    .setProtectedHeader({ alg: 'ES256', kid: 'worker-key' })
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE);
  return (expires ? token.setExpirationTime('5m') : token).sign(privateKey);
}

function call(path: string, { method = 'GET', token, headers = {} }: { method?: string; token?: string; headers?: Record<string, string> } = {}) {
  return proxy(new NextRequest(`http://localhost${path}`, { method, headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) } }));
}

beforeEach(() => {
  jwks = published;
  rpc = { api_gate: { status: 200, body: 'ok' }, consume_anonymous_request_limit: { status: 200, body: true } };
  process.env.POSTGREST_SERVICE_ROLE_KEY = SERVICE_TOKEN;
  routeHeaders = new Headers();
  neon.hits.length = 0;
});

after(() => assert.deepEqual(supabase.hits, []));

test('a token the Worker issued reaches api_gate on Neon as that member', async () => {
  const token = await workerToken();
  const read = await call(GAME_PATH, { token });
  assert.equal(read.status, 200);
  assert.equal(read.headers.get('x-middleware-rewrite'), null);
  assert.equal((await call('/api/media/avatar', { method: 'POST', token })).status, 200);
  const gate = { method: 'POST', path: '/neondb/rest/v1/rpc/api_gate', authorization: `Bearer ${token}` };
  assert.deepEqual(neon.hits, [{ ...gate, body: { bucket_name: null } }, { ...gate, body: { bucket_name: 'notes' } }]);
  assert.deepEqual(supabase.hits, []);
});

test('the gate verdict maps to the same answers as on Supabase', async () => {
  const token = await workerToken();
  for (const [verdict, status] of [['unauthenticated', 401], ['unassured', 403], ['limited', 429]] as const) {
    rpc.api_gate = { status: 200, body: verdict };
    assert.equal((await call('/api/account/export', { token })).status, status, verdict);
  }
  rpc.api_gate = { status: 401, body: { code: 'PGRST301', message: 'JWSError' } };
  assert.equal((await call('/api/account/export', { token })).status, 403, 'Neon refuses the token');
});

test('anything but a live token of this Worker gets 401 and never reaches Neon', async () => {
  const refused: Record<string, string> = {
    issuer: await workerToken({ JWT_ISSUER: 'https://other.test' }),
    audience: await workerToken({ JWT_AUDIENCE: 'anon' }),
    expired: await workerToken({}, seconds() - 3600),
    'same kid, other key': await workerToken({ JWT_SIGNING_KEY: await signingKey('worker-key') }),
    'unknown kid': await workerToken({ JWT_SIGNING_KEY: await signingKey('stranger') }),
    'service role': await signed({ role: 'service_role' }),
    'no session': await signed({ sid: undefined }),
    'two sessions': await signed({ session_id: 'another' }),
    'no expiry': await signed({}, { expires: false }),
    'not a token': 'garbage',
  };
  for (const [reason, token] of Object.entries(refused))
    for (const path of [GAME_PATH, '/api/account/export']) assert.equal((await call(path, { token })).status, 401, `${reason} ${path}`);
  assert.equal((await call(GAME_PATH, { headers: { authorization: 'Basic abc' } })).status, 401);
  assert.deepEqual(neon.hits, []);
});

test('route handlers read the member from the same token', async () => {
  const client = await createClient();
  routeHeaders = new Headers({ authorization: `Bearer ${await workerToken()}` });
  assert.equal(await requestUserId(client), PERSON.userId);
  const claims = await getRequestClaims(client);
  assert.deepEqual([claims?.sub, claims?.email], [PERSON.userId, PERSON.email]);
  for (const headers of [{}, { authorization: `Bearer ${await workerToken({ JWT_ISSUER: 'https://other.test' })}` }]) {
    routeHeaders = new Headers(headers);
    assert.equal(await requestUserId(client), null);
    assert.equal(await getRequestClaims(client), null);
  }
});

test('a visitor is limited on Neon with the service token, whatever old Supabase cookie the browser keeps', async () => {
  const cookie = 'sb-project-auth-token=base64-eyJhY2Nlc3NfdG9rZW4iOiJvbGQifQ';
  for (const headers of [{ 'x-real-ip': '203.0.113.7' }, { 'x-real-ip': '203.0.113.7', cookie }])
    assert.equal((await call(GAME_PATH, { headers })).status, 200);
  assert.equal(neon.hits.length, 2);
  for (const hit of neon.hits) {
    assert.equal(hit.path, '/neondb/rest/v1/rpc/consume_anonymous_request_limit');
    assert.equal(hit.authorization, `Bearer ${SERVICE_TOKEN}`);
    const body = hit.body as { client_key: string; bucket_name: string };
    assert.equal(body.bucket_name, 'catalog');
    assert.match(body.client_key, /^[0-9a-f]{32}$/);
  }
  rpc.consume_anonymous_request_limit = { status: 200, body: false };
  assert.equal((await call(GAME_PATH)).status, 429);
  rpc.consume_anonymous_request_limit = { status: 500, body: { message: 'down' } };
  assert.equal((await call(GAME_PATH)).status, 503);
  neon.hits.length = 0;
  assert.equal((await call('/api/account/export', { headers: { cookie } })).status, 401);
  assert.deepEqual(neon.hits, []);
});

test('without the service token visitors get 503 and the log names the variable once', async (t) => {
  delete process.env.POSTGREST_SERVICE_ROLE_KEY;
  const log = t.mock.method(console, 'error', () => {});
  assert.equal((await call(GAME_PATH)).status, 503);
  assert.equal((await call(GAME_PATH)).status, 503);
  assert.equal(log.mock.callCount(), 1);
  assert.match(String(log.mock.calls[0].arguments[0]), /POSTGREST_SERVICE_ROLE_KEY/);
  assert.deepEqual(neon.hits, []);
  assert.equal((await call(GAME_PATH, { token: await workerToken() })).status, 200, 'members do not depend on it');
});

test('when Neon refuses the service token the log says it once per error code, without the token', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const lines = () => log.mock.calls.map((entry) => entry.arguments.map(String).join(' '));
  const refuse = (status: number, code: string) => {
    rpc.consume_anonymous_request_limit = { status, body: { code, message: `refused ${SERVICE_TOKEN}` } };
  };
  refuse(401, 'PGRST301');
  assert.equal((await call(GAME_PATH)).status, 503);
  assert.equal((await call(GAME_PATH)).status, 503);
  assert.equal(lines().length, 1);
  assert.match(lines()[0], /PGRST301/);
  refuse(403, '42501');
  assert.equal((await call(GAME_PATH)).status, 503);
  assert.equal((await call(GAME_PATH)).status, 503);
  assert.equal(lines().length, 2);
  assert.match(lines()[1], /42501/);
  assert.ok(lines().every((line) => /Check POSTGREST_SERVICE_ROLE_KEY/.test(line)));
  process.env.POSTGREST_SERVICE_ROLE_KEY = 'broken\nservice-token';
  assert.equal((await call(GAME_PATH)).status, 503, 'a token that cannot even be sent');
  assert.equal(lines().length, 3);
  assert.ok(!lines().some((line) => line.includes(SERVICE_TOKEN)));
});

test('a refusal that comes back after a working answer is logged again', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const refused = { status: 401, body: { code: 'PGRST301', message: 'refused' } };
  rpc.consume_anonymous_request_limit = { status: 200, body: true };
  assert.equal((await call(GAME_PATH)).status, 200);
  rpc.consume_anonymous_request_limit = refused;
  assert.equal((await call(GAME_PATH)).status, 503);
  assert.equal(log.mock.callCount(), 1);
  rpc.consume_anonymous_request_limit = { status: 200, body: true };
  assert.equal((await call(GAME_PATH)).status, 200);
  rpc.consume_anonymous_request_limit = refused;
  assert.equal((await call(GAME_PATH)).status, 503);
  assert.equal(log.mock.callCount(), 2);
});

test('when Neon is out of reach or failing the log does not blame the service token', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  rpc.consume_anonymous_request_limit = { status: 500, body: { message: 'down' } };
  assert.equal((await call(GAME_PATH)).status, 503);
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  globalThis.fetch = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  assert.equal((await call(GAME_PATH)).status, 503);
  const lines = log.mock.calls.map((entry) => String(entry.arguments[0]));
  assert.equal(lines.length, 2);
  assert.ok(lines.every((line) => /Neon Data API did not answer/.test(line) && !/POSTGREST_SERVICE_ROLE_KEY/.test(line)), lines.join('\n'));
});
