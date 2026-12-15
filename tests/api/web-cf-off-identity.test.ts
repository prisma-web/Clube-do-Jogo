import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

delete process.env.NEXT_PUBLIC_CF_API_URL;
delete process.env.NEXT_PUBLIC_NEON_DATA_API_URL;

let routeHeaders = new Headers();
mock.module('next/headers', { exports: { headers: async () => routeHeaders, cookies: async () => ({ getAll: () => [], set() {} }) } });

const { apiFetch } = await import('../../apps/web/src/lib/api-client');
const { anonymousGate } = await import('../../apps/web/src/lib/rate-limit');
const { requestUserId } = await import('../../apps/web/src/lib/request-user');
const { getRequestClaims } = await import('../../apps/web/src/lib/supabase/server');

type Client = Parameters<typeof requestUserId>[0];
let asked: unknown[] = [];
const client = (reply: unknown) =>
  ({ auth: { getClaims: async (token?: string) => {
    asked.push(token);
    return reply;
  } } }) as unknown as Client;

beforeEach(() => {
  asked = [];
  routeHeaders = new Headers();
});

test('without Cloudflare apiFetch hands path and options to fetch untouched', async () => {
  const calls: unknown[][] = [];
  globalThis.fetch = (async (...args: unknown[]) => {
    calls.push(args);
    return Response.json({});
  }) as typeof fetch;
  const init = { method: 'POST', body: '{}' };
  const pending = apiFetch('/api/push/club-game', init);
  assert.equal(calls.length, 1, 'the request leaves before the page can unload');
  await pending;
  assert.equal(calls[0][0], '/api/push/club-game');
  assert.equal(calls[0][1], init);
});

test('without Cloudflare Supabase decides who the request is, by cookie or by bearer', async () => {
  const member = client({ data: { claims: { sub: 'member-1', email: 'ana@example.com', session_id: 's-1' } }, error: null });
  assert.equal(await requestUserId(member), 'member-1');
  routeHeaders = new Headers({ authorization: 'Bearer app-token' });
  const claims = await getRequestClaims(member);
  assert.deepEqual([claims?.sub, claims?.email], ['member-1', 'ana@example.com']);
  assert.deepEqual(asked, [undefined, 'app-token']);
});

test('without Cloudflare a failed verification or no session is nobody', async () => {
  for (const reply of [{ data: null, error: null }, { data: { claims: { sub: 'member-1' } }, error: new Error('JWKS 503') }]) {
    assert.equal(await requestUserId(client(reply)), null);
    assert.equal(await getRequestClaims(client(reply)), null);
  }
});

test('without Cloudflare a refused visitor limit stays silent', async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
  const log = t.mock.method(console, 'error', () => {});
  const asked: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    asked.push(String(input));
    return Response.json({ code: 'PGRST301', message: 'refused' }, { status: 401 });
  }) as typeof fetch;
  assert.equal(await anonymousGate(new Headers()), 'unavailable');
  assert.deepEqual(asked, ['https://project.supabase.test/rest/v1/rpc/consume_anonymous_request_limit']);
  assert.deepEqual(log.mock.calls.map((entry) => String(entry.arguments[0])).filter((line) => !line.includes('ExperimentalWarning')), []);
});
