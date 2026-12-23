import assert from 'node:assert/strict';
import { after, beforeEach, test, type TestContext } from 'node:test';

const API = 'https://api.clube.test';
process.env.NEXT_PUBLIC_CF_API_URL = API;
process.env.NEXT_PUBLIC_NEON_DATA_API_URL = 'https://neon.test/rest/v1';
const SITE = 'https://clube.test';
const page = { baseURI: `${SITE}/jogos` };
Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL(`${SITE}/jogos`) });
Object.defineProperty(globalThis, 'document', { configurable: true, value: page });

type Call = { path: string; authorization: string | null; init: RequestInit | undefined };
let calls: Call[] = [];
let refreshes = 0;
let refresh: () => Response | Promise<Response> = () => new Response(null, { status: 500 });
let answer: (authorization: string | null) => Response | Promise<Response> = () => Response.json({});

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = String(input);
  if (path === `${API}/v1/auth/refresh`) {
    refreshes += 1;
    return refresh();
  }
  const authorization = new Headers(init?.headers).get('authorization');
  calls.push({ path, authorization, init });
  return answer(authorization);
}) as typeof fetch;

const session = () => Response.json({ access_token: `access-${refreshes}`, expires_in: 900, user: { id: '11111111-1111-4111-8111-111111111111' } });

const settled = (request: Promise<unknown>) =>
  Promise.race([request.then(() => 'answered', (error: unknown) => error), new Promise((resolve) => setTimeout(resolve, 500, 'still waiting'))]);

function hangingRefresh(t: TestContext, ending: () => Response) {
  let release: () => void = () => {};
  refresh = () => new Promise((resolve) => { release = () => resolve(ending()); });
  t.after(async () => {
    release();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

const { apiFetch } = await import('../../apps/web/src/lib/api-client');
const { webCf } = await import('../../apps/web/src/lib/cf-ports');

after(() => webCf()?.auth.close());

beforeEach(() => {
  calls = [];
  answer = () => Response.json({});
});

test('while cf-api is down the request still goes out, as a visitor', async () => {
  refresh = () => {
    throw new TypeError('Failed to fetch');
  };
  assert.equal((await apiFetch('/api/discover')).status, 200);
  assert.deepEqual(calls.map(({ path, authorization }) => [path, authorization]), [['/api/discover', null]]);
});

test('while cf-api is down a member route fails as unavailable, not as signed out', async () => {
  refresh = () => new Response(null, { status: 503 });
  answer = () => new Response(null, { status: 401 });
  await assert.rejects(apiFetch('/api/account/export'), { name: 'CfAuthError', status: 503 });
});

test('a caller that gives up does not wait for a hanging session', async (t) => {
  refreshes = 0;
  hangingRefresh(t, () => new Response(null, { status: 500 }));
  assert.equal(await settled(apiFetch('/api/push/subscribe', { signal: AbortSignal.abort('left') })), 'left');
  assert.equal(refreshes, 0, 'an aborted call asks for nothing');
  const timeout = await settled(apiFetch('/api/push/subscribe', { method: 'DELETE', signal: AbortSignal.timeout(20) }));
  assert.equal((timeout as Error).name, 'TimeoutError');
  assert.equal(refreshes, 1);
  assert.deepEqual(calls, []);
});

test('a member request carries the session token and keeps its own options', async () => {
  refresh = session;
  refreshes = 0;
  await apiFetch('/api/push/club-game', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"a":1}', keepalive: true });
  await apiFetch('/api/discover');
  assert.deepEqual(calls.map((call) => call.authorization), ['Bearer access-1', 'Bearer access-1']);
  assert.equal(refreshes, 1, 'one session serves every request');
  const { init } = calls[0];
  assert.deepEqual([init?.method, init?.body, init?.keepalive, new Headers(init?.headers).get('content-type')], ['POST', '{"a":1}', true, 'application/json']);
});

test('a refused token is renewed and the request repeated once', async () => {
  answer = (authorization) => new Response(null, { status: authorization === 'Bearer access-2' ? 200 : 401 });
  assert.equal((await apiFetch('/api/discover')).status, 200);
  assert.deepEqual(calls.map((call) => call.authorization), ['Bearer access-1', 'Bearer access-2']);
  calls = [];
  answer = () => new Response(null, { status: 401 });
  assert.equal((await apiFetch('/api/discover')).status, 401);
  assert.equal(calls.length, 2, 'it does not loop');
});

test('a caller that gives up does not wait for a hanging renewal', async (t) => {
  hangingRefresh(t, session);
  answer = () => new Response(null, { status: 401 });
  const timeout = await settled(apiFetch('/api/push/subscribe', { method: 'DELETE', signal: AbortSignal.timeout(20) }));
  assert.equal((timeout as Error).name, 'TimeoutError');
  assert.equal(calls.length, 1);
});

test('a refused token whose renewal fails is reported as unavailable, not as signed out', async () => {
  refresh = session;
  answer = () => new Response(null, { status: 401 });
  assert.ok(await webCf()?.auth.getAccessToken());
  refresh = () => new Response(null, { status: 503 });
  await assert.rejects(apiFetch('/api/account/export'), { name: 'CfAuthError', status: 503 });
});

test('a renewal that brings the refused token back does not repeat the request', async () => {
  await apiFetch('/api/discover');
  const held = calls[0].authorization?.replace('Bearer ', '');
  calls = [];
  refreshes = 0;
  refresh = () => Response.json({ access_token: held, expires_in: 900, user: { id: '11111111-1111-4111-8111-111111111111' } });
  answer = () => new Response(null, { status: 401 });
  assert.equal((await apiFetch('/api/discover')).status, 401);
  assert.deepEqual([calls.length, refreshes], [1, 1]);
});

test('a late refusal of a token already renewed reuses the new one', async () => {
  refresh = session;
  refreshes = 100;
  let refuseLate: () => void = () => {};
  const late = new Promise<Response>((resolve) => { refuseLate = () => resolve(new Response(null, { status: 401 })); });
  const refusals = [new Response(null, { status: 401 }), late];
  answer = (authorization) => (authorization === 'Bearer access-101' ? Response.json({}) : refusals.shift() ?? new Response(null, { status: 401 }));
  const first = apiFetch('/api/discover');
  const second = apiFetch('/api/search?q=hades');
  assert.equal((await first).status, 200);
  refuseLate();
  assert.equal((await second).status, 200);
  assert.equal(refreshes, 101, 'one renewal serves both');
});

test('an unavailable gate is not a refused token', async () => {
  refreshes = 0;
  answer = () => new Response(null, { status: 503 });
  assert.equal((await apiFetch('/api/discover')).status, 503);
  assert.deepEqual([calls.length, refreshes], [1, 0]);
});

test('the token never leaves for another origin', async () => {
  const elsewhere = ['https://elsewhere.test/x', '//elsewhere.test/x', '/\\elsewhere.test/x', '/\t/elsewhere.test/x', '/\n/elsewhere.test/x', '\\\\elsewhere.test/x'];
  for (const path of elsewhere) {
    assert.equal(new URL(path, SITE).origin, 'https://elsewhere.test');
    await apiFetch(path);
  }
  assert.deepEqual(calls.filter((call) => call.authorization).map((call) => call.path), []);
  assert.equal(calls.length, elsewhere.length);
  calls = [];
  for (const path of ['/api/discover', `${SITE}/api/discover`]) await apiFetch(path);
  assert.ok(calls.every((call) => call.authorization), 'this site still gets it');
});

test('a path is resolved like fetch does, against the base of the document', async (t) => {
  t.after(() => Object.assign(page, { baseURI: `${SITE}/jogos` }));
  page.baseURI = 'https://elsewhere.test/';
  await apiFetch('/api/discover');
  await apiFetch(`${SITE}/api/discover`);
  assert.deepEqual(calls.map((call) => Boolean(call.authorization)), [false, true]);
});

test('outside a browser there is no site of its own, so no token', async () => {
  const site = Object.getOwnPropertyDescriptor(globalThis, 'document')!;
  Reflect.deleteProperty(globalThis, 'document');
  try {
    await apiFetch('/api/discover');
  } finally {
    Object.defineProperty(globalThis, 'document', site);
  }
  assert.deepEqual(calls.map((call) => call.authorization), [null]);
});

test('once the session is refused for good, requests go out as a visitor', async () => {
  refresh = () => new Response(null, { status: 401 });
  answer = (authorization) => new Response(null, { status: authorization ? 401 : 200 });
  assert.equal((await apiFetch('/api/discover')).status, 401);
  calls = [];
  assert.equal((await apiFetch('/api/discover')).status, 200);
  assert.deepEqual(calls.map((call) => call.authorization), [null]);
});
