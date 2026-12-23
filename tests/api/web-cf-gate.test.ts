import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, beforeEach, mock, test, type TestContext } from 'node:test';
import { exportJWK, generateKeyPair, importJWK, SignJWT } from 'jose';
import { NextRequest } from 'next/server';
import { issueAccessToken, signingKeys } from '../../apps/cf-api/src/auth/tokens';
import { countVisitor, type VisitorState } from '../../apps/cf-api/src/durable-objects/visitor-window';
import type { Env } from '../../apps/cf-api/src/env';

type Hit = { method: string; path: string; authorization: string | null; body: unknown };
type Reply = { status: number; body: unknown };

async function fake(reply: (path: string, body: unknown) => Reply | Promise<Reply>) {
  const hits: Hit[] = [];
  const read = async (request: IncomingMessage) => {
    let text = '';
    for await (const chunk of request) text += chunk;
    return text ? JSON.parse(text) : null;
  };
  const server = createServer(async (request, response) => {
    const path = request.url ?? '/';
    const sent = await read(request);
    hits.push({ method: request.method ?? '', path, authorization: request.headers.authorization ?? null, body: sent });
    const { status, body } = await reply(path, sent);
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
const LIMIT_SECRET = 'visitor-limit-secret';
const LIMIT_PATH = '/v1/limits/visitor';
const PERSON = { userId: '11111111-1111-4111-8111-111111111111', email: 'ana@example.com', sessionId: '22222222-2222-4222-8222-222222222222' };
const GAME_PATH = '/api/search?q=hades';

let jwks: Reply = { status: 503, body: {} };
let rpc: Record<string, Reply> = {};
let visitors: VisitorState | undefined;
const countedByWorker = (body: unknown): Reply => {
  const { state, ...answer } = countVisitor(visitors, (body as { key: string }).key, Date.now());
  visitors = state;
  return { status: 200, body: answer };
};
let limiter: (body: unknown) => Reply | Promise<Reply> = countedByWorker;
const worker = await fake((path, body) => (path === LIMIT_PATH ? limiter(body) : jwks));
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

const webServiceKey = await signingKey('web-site');
const env = {
  JWT_SIGNING_KEY: await signingKey('worker-key'),
  JWT_WEB_SERVICE_PUBLIC_KEY: JSON.stringify({ ...JSON.parse(webServiceKey), d: undefined }),
  JWT_ISSUER: worker.url,
  JWT_AUDIENCE: 'authenticated',
} as Env;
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

type Call = { method?: string; token?: string; headers?: Record<string, string> };

function answer(path: string, { method = 'GET', token, headers = {} }: Call = {}) {
  const background: Promise<unknown>[] = [];
  const request = new NextRequest(`http://localhost${path}`, { method, headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  return { response: proxy(request, { waitUntil: (work) => background.push(work) }), background };
}

async function call(path: string, options?: Call) {
  const { response, background } = answer(path, options);
  const answered = await response;
  await Promise.all(background);
  return answered;
}

beforeEach(() => {
  jwks = published;
  rpc = { api_gate: { status: 200, body: 'ok' }, consume_anonymous_request_limit: { status: 200, body: true } };
  limiter = countedByWorker;
  visitors = undefined;
  worker.hits.length = 0;
  process.env.VISITOR_LIMIT_SECRET = LIMIT_SECRET;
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
    "the web server's published key": await new SignJWT({ role: 'authenticated', sub: PERSON.userId, sid: PERSON.sessionId, email: PERSON.email })
      .setProtectedHeader({ alg: 'ES256', kid: 'web-site' })
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setExpirationTime('5m')
      .sign(await importJWK(JSON.parse(webServiceKey), 'ES256')),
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

const limitCalls = () => worker.hits.filter(({ path }) => path === LIMIT_PATH);
let addresses = 0;
const visitor = (ip = `198.51.100.${(addresses += 1)}`) => ({ headers: { 'x-real-ip': ip } });
const answers = (verdict: string, retryAfterSeconds = 0): Reply => ({ status: 200, body: { verdict, retryAfterSeconds } });

test('a visitor is limited by the Worker and never reaches Neon, whatever old Supabase cookie the browser keeps', async () => {
  const cookie = 'sb-project-auth-token=base64-eyJhY2Nlc3NfdG9rZW4iOiJvbGQifQ';
  for (const headers of [{ 'x-real-ip': '203.0.113.7' }, { 'x-real-ip': '203.0.113.7', cookie }])
    assert.equal((await call(GAME_PATH, { headers })).status, 200);
  const [first, second] = limitCalls();
  assert.equal(limitCalls().length, 2);
  assert.equal(first.method, 'POST');
  assert.equal(first.authorization, `Bearer ${LIMIT_SECRET}`);
  assert.match((first.body as { key: string }).key, /^[0-9a-f]{32}$/);
  assert.deepEqual(second.body, first.body);
  assert.equal((await call('/api/account/export', { headers: { cookie } })).status, 401);
  assert.equal(limitCalls().length, 2);
  assert.deepEqual(neon.hits, []);
});

test('the Worker counts the address of the visitor, hashed, not the one of the server that asks', async () => {
  const addresses = [{ 'x-real-ip': '203.0.113.20' }, { 'x-forwarded-for': '203.0.113.21, 10.0.0.1' }, { 'x-real-ip': '203.0.113.20', 'x-forwarded-for': '203.0.113.99' }];
  for (const headers of addresses) await call(GAME_PATH, { headers });
  const keys = limitCalls().map((hit) => (hit.body as { key: string }).key);
  assert.equal(keys[0], keys[2]);
  assert.notEqual(keys[0], keys[1]);
  assert.ok(!JSON.stringify(worker.hits).includes('203.0.113'));
});

test('a visitor is answered before the Worker counts the read, and the count outlives the answer', async () => {
  let count = () => {};
  const held = new Promise<void>((resolve) => (count = resolve));
  limiter = async (body) => {
    await held;
    return countedByWorker(body);
  };
  const { response, background } = answer(GAME_PATH, visitor());
  assert.equal((await response).status, 200);
  assert.equal(visitors, undefined, 'not counted yet');
  assert.equal(background.length, 1);
  count();
  await Promise.all(background);
  assert.equal((visitors as VisitorState | undefined)?.all.hits, 1);
});

test('a burst of one visitor passes 60 reads on this server even before the Worker answers', async () => {
  let count = () => {};
  const held = new Promise<void>((resolve) => (count = resolve));
  limiter = async (body) => {
    await held;
    return countedByWorker(body);
  };
  const eager = visitor('203.0.113.31');
  const burst = Array.from({ length: 200 }, () => answer(GAME_PATH, eager));
  const statuses = (await Promise.all(burst.map(({ response }) => response))).map(({ status }) => status);
  assert.equal(statuses.filter((status) => status === 200).length, 60);
  assert.equal(statuses.filter((status) => status === 429).length, 140);
  count();
  await Promise.all(burst.flatMap(({ background }) => background));
  assert.equal(limitCalls().length, 60);
});

test('reads the visitor made on other servers count here from the first answer of the Worker', async (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now: start });
  limiter = () => answers('client', 20);
  const eager = visitor('203.0.113.32');
  assert.equal((await call(GAME_PATH, eager)).status, 200, 'answered before the refusal arrives');
  for (let i = 0; i < 3; i += 1) assert.equal((await call(GAME_PATH, eager)).status, 429);
  assert.equal(limitCalls().length, 1);
  assert.equal((await call(GAME_PATH, visitor())).status, 200, 'another visitor');
  limiter = () => answers('ok');
  t.mock.timers.setTime(start + 20_000);
  assert.equal((await call(GAME_PATH, eager)).status, 200);
});

test('the 61st read of a visitor in a minute gets 429, and their next ones do not ask the Worker again until it ends', async (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const eager = visitor('203.0.113.30');
  for (let i = 0; i < 60; i += 1) assert.equal((await call(GAME_PATH, eager)).status, 200, `read ${i + 1}`);
  const refused = await call(GAME_PATH, eager);
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get('retry-after'), '60');
  assert.deepEqual(await refused.json(), { error: 'Muitas solicitações. Tente novamente em um minuto.' });
  assert.equal((await call(GAME_PATH, eager)).status, 429);
  assert.equal(limitCalls().length, 60);
  assert.equal((await call(GAME_PATH, visitor())).status, 200, 'another visitor');
  t.mock.timers.setTime(start + 60_000);
  assert.equal((await call(GAME_PATH, eager)).status, 200);
  assert.deepEqual(neon.hits, []);
});

test('when visitors together used the minute, nobody signed out asks the Worker until it ends', async (t) => {
  const start = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now: start });
  limiter = () => answers('everyone', 40);
  assert.equal((await call(GAME_PATH, visitor())).status, 200, 'answered before the refusal arrives');
  for (let i = 0; i < 3; i += 1) assert.equal((await call(GAME_PATH, visitor())).status, 429);
  assert.equal(limitCalls().length, 1);
  limiter = () => answers('ok');
  t.mock.timers.setTime(start + 40_000);
  assert.equal((await call(GAME_PATH, visitor())).status, 200);
});

const WORKER_PAUSE_MS = 30_000;
const COUNT_WINDOW_MS = 60_000;
const UNAUTHORIZED: Reply = { status: 401, body: { error: 'unauthorized' } };
let nextStart = Date.now() + 600_000;

function workerOutage(t: TestContext) {
  const log = t.mock.method(console, 'error', () => {});
  t.mock.timers.enable({ apis: ['Date'], now: nextStart });
  nextStart += 600_000;
  return {
    lines: () => log.mock.calls.map((entry) => entry.arguments.map(String).join(' ')),
    async recover() {
      limiter = () => answers('ok');
      t.mock.timers.tick(WORKER_PAUSE_MS);
      const before = limitCalls().length;
      assert.equal((await call(GAME_PATH, visitor())).status, 200);
      assert.equal(limitCalls().length, before + 1, 'the Worker counts again');
    },
  };
}

async function assertCountedHere(eager: string, others: string) {
  for (let i = 0; i < 60; i += 1) assert.equal((await call(GAME_PATH, visitor(eager))).status, 200, `read ${i + 1}`);
  assert.equal((await call(GAME_PATH, visitor(eager))).status, 429, 'the 61st read of a visitor');
  for (let i = 0; i < 540; i += 1) assert.equal((await call(GAME_PATH, visitor(`${others}.${i % 200}`))).status, 200, `visitor ${i + 1}`);
  assert.equal((await call(GAME_PATH, visitor(`${others}.201`))).status, 429, 'the 601st read of everyone');
  assert.equal((await call(GAME_PATH, { token: await workerToken() })).status, 200, 'a member');
}

for (const [reason, secret, logged] of [
  ['missing', undefined, /VISITOR_LIMIT_SECRET is not set/],
  ['not sendable', 'broken\nvisitor-secret', /VISITOR_LIMIT_SECRET is not a value a header can carry/],
] as const)
  test(`with the secret ${reason}, this server counts visitors itself, never asks the Worker and says so once`, async (t) => {
    const { lines, recover } = workerOutage(t);
    if (secret === undefined) delete process.env.VISITOR_LIMIT_SECRET;
    else process.env.VISITOR_LIMIT_SECRET = secret;
    await assertCountedHere('203.0.113.50', '192.0.2');
    assert.deepEqual(limitCalls(), []);
    assert.equal(lines().length, 1);
    assert.match(lines()[0], logged);
    assert.ok(!/visitor-secret|203\.0\.113|192\.0\.2|503/.test(lines()[0]));
    process.env.VISITOR_LIMIT_SECRET = LIMIT_SECRET;
    t.mock.timers.tick(COUNT_WINDOW_MS);
    await recover();
  });

test('while the Worker refuses the secret, this server counts visitors itself and asks again only after a pause', async (t) => {
  const { lines, recover } = workerOutage(t);
  limiter = () => UNAUTHORIZED;
  await assertCountedHere('203.0.113.60', '192.0.2');
  assert.equal(limitCalls().length, 1);
  t.mock.timers.tick(COUNT_WINDOW_MS);
  assert.equal((await call(GAME_PATH, visitor())).status, 200);
  assert.equal(limitCalls().length, 2);
  t.mock.timers.tick(WORKER_PAUSE_MS - 1);
  assert.equal((await call(GAME_PATH, visitor())).status, 200);
  assert.equal(limitCalls().length, 2);
  t.mock.timers.tick(1);
  assert.equal((await call(GAME_PATH, visitor())).status, 200);
  assert.equal(limitCalls().length, 3);
  assert.equal(lines().length, 1);
  await recover();
});

test('a visitor is served whenever the Worker does not answer with a verdict, and the log says why once per reason', async (t) => {
  const { lines, recover } = workerOutage(t);
  const failures: [Reply, RegExp][] = [
    [UNAUTHORIZED, /unauthorized.*VISITOR_LIMIT_SECRET/],
    [{ status: 503, body: { error: 'not_configured' } }, /not_configured.*VISITOR_LIMIT_SECRET/],
    [{ status: 500, body: { error: 'internal' } }, /internal/],
    [{ status: 429, body: 'error code: 1027' }, /HTTP 429/],
    [{ status: 200, body: { verdict: 'maybe' } }, /HTTP 200/],
    [{ status: 200, body: null }, /HTTP 200/],
  ];
  for (const [index, [reply]] of failures.entries()) {
    limiter = () => reply;
    assert.equal((await call(GAME_PATH, visitor())).status, 200);
    assert.equal((await call(GAME_PATH, visitor())).status, 200);
    assert.equal(limitCalls().length, index + 1);
    t.mock.timers.tick(WORKER_PAUSE_MS);
  }
  assert.equal(lines().length, 5);
  for (const [index, [, expected]] of failures.slice(0, 5).entries()) assert.match(lines()[index], expected);
  assert.ok(!lines().some((line) => line.includes(LIMIT_SECRET)));
  assert.deepEqual(neon.hits, []);
  await recover();
});

test('a silent Worker holds back nobody, and only one read asks when the pause ends', async (t) => {
  const { lines, recover } = workerOutage(t);
  limiter = () => new Promise<Reply>(() => {});
  const asked = performance.now();
  const { response, background } = answer(GAME_PATH, visitor());
  assert.equal((await response).status, 200);
  assert.ok(performance.now() - asked < 1_000, 'the first visitor does not wait for the Worker');
  await Promise.all(background);
  assert.ok(performance.now() - asked < 8_000, 'the server gives up on the Worker after a few seconds');
  for (let i = 0; i < 5; i += 1) assert.equal((await call(GAME_PATH, visitor())).status, 200);
  assert.equal(limitCalls().length, 1);
  assert.equal(lines().length, 1);
  assert.match(lines()[0], /no answer/);
  assert.ok(!lines()[0].includes('VISITOR_LIMIT_SECRET'));
  t.mock.timers.tick(WORKER_PAUSE_MS);
  limiter = () => UNAUTHORIZED;
  const together = await Promise.all(Array.from({ length: 5 }, () => call(GAME_PATH, visitor())));
  assert.deepEqual(together.map(({ status }) => status), [200, 200, 200, 200, 200]);
  assert.equal(limitCalls().length, 2);
  await recover();
  await call(GAME_PATH, visitor());
  assert.equal(limitCalls().length, 4, 'every read after the recovery');
});

test('a visitor the Worker refused stays refused when the Worker stops answering', async (t) => {
  const { recover } = workerOutage(t);
  limiter = () => answers('client', 60);
  const eager = visitor('203.0.113.70');
  assert.equal((await call(GAME_PATH, eager)).status, 200, 'answered before the refusal arrives');
  assert.equal((await call(GAME_PATH, eager)).status, 429);
  limiter = () => UNAUTHORIZED;
  assert.equal((await call(GAME_PATH, visitor())).status, 200);
  assert.equal((await call(GAME_PATH, eager)).status, 429);
  await recover();
});

test('a failure that comes back after a working answer is logged again', async (t) => {
  const { lines, recover } = workerOutage(t);
  for (const [reply, logged] of [[answers('ok'), 0], [UNAUTHORIZED, 1], [answers('ok'), 1], [UNAUTHORIZED, 2]] as const) {
    limiter = () => reply;
    assert.equal((await call(GAME_PATH, visitor())).status, 200);
    assert.equal(lines().length, logged);
    t.mock.timers.tick(WORKER_PAUSE_MS);
  }
  await recover();
});

test('when visitors used the day of the Worker, this server counts them itself until it ends and says so once', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const start = nextStart;
  t.mock.timers.enable({ apis: ['Date'], now: start });
  limiter = () => answers('day', 3600);
  const eager = visitor('203.0.113.40');
  for (let i = 0; i < 60; i += 1) assert.equal((await call(GAME_PATH, eager)).status, 200, `read ${i + 1}`);
  assert.equal((await call(GAME_PATH, eager)).status, 429);
  for (let i = 0; i < 540; i += 1) assert.equal((await call(GAME_PATH, visitor(`192.0.2.${i % 200}`))).status, 200, `visitor ${i + 1}`);
  assert.equal((await call(GAME_PATH, visitor('192.0.2.201'))).status, 429, 'the 601st read of everyone');
  assert.equal((await call(GAME_PATH, { token: await workerToken() })).status, 200, 'a member');
  t.mock.timers.setTime(start + 60_000);
  assert.equal((await call(GAME_PATH, eager)).status, 200);
  assert.equal(limitCalls().length, 1);
  assert.equal(log.mock.callCount(), 1);
  assert.match(String(log.mock.calls[0].arguments[0]), /daily calls/);
  limiter = () => answers('ok');
  t.mock.timers.setTime(start + 3_600_000);
  assert.equal((await call(GAME_PATH, eager)).status, 200);
  assert.equal(limitCalls().length, 2);
  assert.deepEqual(neon.hits.filter(({ path }) => !path.endsWith('/api_gate')), []);
});

test('a read refused because visitors together used the minute does not spend the minute of that visitor', async (t) => {
  const start = nextStart + 4 * 3_600_000;
  t.mock.timers.enable({ apis: ['Date'], now: start });
  limiter = () => answers('ok');
  for (let i = 0; i < 600; i += 1) assert.equal((await call(GAME_PATH, visitor(`192.0.${2 + (i % 3)}.${i % 200}`))).status, 200, `visitor ${i + 1}`);
  const insistent = visitor('203.0.113.80');
  t.mock.timers.setTime(start + 30_000);
  for (let i = 0; i < 60; i += 1) assert.equal((await call(GAME_PATH, insistent)).status, 429);
  t.mock.timers.setTime(start + 60_000);
  assert.equal((await call(GAME_PATH, insistent)).status, 200);
});

test('visitors counted here never push out the count of a member', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.timers.enable({ apis: ['Date'], now: nextStart + 2 * 3_600_000 });
  limiter = () => answers('day', 3600);
  const token = await workerToken();
  for (let i = 0; i < 60; i += 1) assert.equal((await call(GAME_PATH, { token })).status, 200, `read ${i + 1}`);
  assert.equal((await call(GAME_PATH, { token })).status, 429);
  for (let i = 0; i < 10_050; i += 1) await call(GAME_PATH, visitor(`2001:db8:${i.toString(16)}:1::1`));
  assert.equal((await call(GAME_PATH, { token })).status, 429);
});
