import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { NextRequest } from 'next/server';
import { issueAccessToken, signingKeys } from '../../apps/cf-api/src/auth/tokens';
import type { Env } from '../../apps/cf-api/src/env';

const API = 'https://api.clube.test';
process.env.NEXT_PUBLIC_CF_API_URL = API;
process.env.NEXT_PUBLIC_NEON_DATA_API_URL = 'https://neon.test/rest/v1';

async function workerEnv(kid: string) {
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  return { JWT_SIGNING_KEY: JSON.stringify({ ...(await exportJWK(privateKey)), kid }), JWT_ISSUER: API, JWT_AUDIENCE: 'authenticated' } as Env;
}

const env = await workerEnv('worker-key');
const rotated = await workerEnv('next-key');
const MINUTE = 60_000;
const COOLDOWN = 5_000;
const down = () => new Response('bad gateway', { status: 502 });
const publish = async (signer: Env) => {
  const { jwks } = await signingKeys(signer);
  return () => Response.json(jwks);
};

let keys: () => Response = down;
let keyReads = 0;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  if (String(input) !== `${API}/.well-known/jwks.json`) return Response.json('ok');
  keyReads += 1;
  return keys();
}) as typeof fetch;

let routeHeaders = new Headers();
mock.module('next/headers', { exports: { headers: async () => routeHeaders, cookies: async () => ({ getAll: () => [], set() {} }) } });
mock.timers.enable({ apis: ['Date'], now: Date.now() });
const log = mock.method(console, 'error', () => {});

const { proxy } = await import('../../apps/web/src/proxy');
const { requestUserId } = await import('../../apps/web/src/lib/request-user');
const { createClient } = await import('../../apps/web/src/lib/supabase/server');

const PERSON = { userId: '11111111-1111-4111-8111-111111111111', email: 'ana@example.com', sessionId: 's-1' };
const token = (signer = env) => issueAccessToken(signer, PERSON, Math.floor(Date.now() / 1000));
const read = (bearer: string, path = '/api/account/export') => proxy(new NextRequest(`http://localhost${path}`, { headers: { authorization: `Bearer ${bearer}` } }));

beforeEach(() => {
  log.mock.resetCalls();
  mock.timers.tick(COOLDOWN);
  keyReads = 0;
});

test('while the Worker keys are out of reach members get 503, not an expired session, and the log says why', async () => {
  for (const path of ['/api/account/export', '/api/search?q=hades']) {
    const refused = await read(await token(), path);
    assert.equal(refused.status, 503);
    assert.match((await refused.json()).error, /Tente novamente/);
  }
  assert.ok(log.mock.calls.some((entry) => /cf-api JWKS/.test(String(entry.arguments[0]))));
  assert.equal((await read('garbage')).status, 401, 'what is not a token needs no key');
});

test('a key answer that is not a key set counts as out of reach', async () => {
  keys = () => Response.json({ oops: true });
  assert.equal((await read(await token())).status, 503);
  assert.equal(keyReads, 1);
});

test('an outage costs one read of the keys every few seconds and one log line a minute, however many requests arrive', async () => {
  mock.timers.tick(MINUTE);
  keys = down;
  const burst = async () => {
    for (let n = 0; n < 25; n += 1) assert.equal((await read(await token())).status, 503);
    assert.ok((await Promise.all(Array.from({ length: 25 }, async () => (await read(await token())).status))).every((status) => status === 503));
  };
  await burst();
  assert.deepEqual([keyReads, log.mock.callCount()], [1, 1]);
  mock.timers.tick(COOLDOWN);
  await burst();
  assert.deepEqual([keyReads, log.mock.callCount()], [2, 1]);
  mock.timers.tick(MINUTE);
  await burst();
  assert.deepEqual([keyReads, log.mock.callCount()], [3, 2]);
});

test('a route handler does not take an unreadable key set for a signed-out member', async () => {
  keys = down;
  routeHeaders = new Headers({ authorization: `Bearer ${await token()}` });
  await assert.rejects(requestUserId(await createClient()));
});

test('access returns with the keys, and they outlive a short outage', async () => {
  keys = await publish(env);
  assert.equal((await read(await token())).status, 200);
  keys = down;
  mock.timers.tick(59 * MINUTE);
  assert.equal((await read(await token())).status, 200);
  assert.equal(log.mock.callCount(), 0);
});

test('a new signing key is picked up at once, long before the kept keys age out', async () => {
  keys = down;
  assert.equal((await read(await token(rotated))).status, 503, 'the new key cannot be read yet');
  assert.equal((await read(await token(env))).status, 200, 'the kept key still opens the gate during the pause');
  keys = await publish(rotated);
  mock.timers.tick(COOLDOWN);
  assert.equal((await read(await token(rotated))).status, 200);
  assert.equal((await read(await token(env))).status, 401, 'the withdrawn key no longer opens the gate');
});

test('kept keys are not trusted past the hour the Worker publishes them for', async () => {
  keys = down;
  mock.timers.tick(61 * MINUTE);
  assert.equal((await read(await token(rotated))).status, 503);
});

test('a token that does not say which of two published keys signed it is refused, not an outage', async () => {
  const [old, next] = await Promise.all([signingKeys(env), signingKeys(rotated)]);
  keys = () => Response.json({ keys: [...old.jwks.keys, ...next.jwks.keys] });
  assert.equal((await read(await token(env))).status, 200);
  assert.equal((await read(await token(rotated))).status, 200);
  const unnamed = await new SignJWT({ role: 'authenticated', sub: PERSON.userId, sid: PERSON.sessionId })
    .setProtectedHeader({ alg: 'ES256' })
    .setIssuer(API)
    .setAudience('authenticated')
    .setExpirationTime(Math.floor(Date.now() / 1000) + 300)
    .sign(next.privateKey);
  assert.equal((await read(unnamed)).status, 401);
  assert.equal(log.mock.callCount(), 0);
});
