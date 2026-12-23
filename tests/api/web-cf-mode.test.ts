import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { NextRequest } from 'next/server';
import { deleteCfAccount } from '@clube-do-jogo/data';
import { assertSharedTopics } from '../fixtures/cf-realtime';

process.env.NEXT_PUBLIC_CF_API_URL = 'https://api.clube.test/';
process.env.NEXT_PUBLIC_NEON_DATA_API_URL = 'https://neon.test/rest/v1';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';

const USER = '11111111-1111-4111-8111-111111111111';
globalThis.fetch = (async () => Response.json({ error: 'invalid_grant' }, { status: 401 })) as typeof fetch;
const assurance: string[] = [];
mock.module('@supabase/ssr', {
  exports: {
    createServerClient: () => ({
      auth: {
        getClaims: async () => ({ data: { claims: { sub: 'member-1' } }, error: null }),
        mfa: {
          getAuthenticatorAssuranceLevel: async () => {
            assurance.push('asked');
            return { data: { currentLevel: 'aal1', nextLevel: 'aal2' }, error: null };
          },
        },
      },
    }),
    createBrowserClient: () => {
      throw new Error('Supabase must not be touched in Cloudflare mode');
    },
  },
});

const { cfBackend } = await import('../../apps/web/src/lib/cf-backend');
const { createWebCfPorts, webCf } = await import('../../apps/web/src/lib/cf-ports');
const { createDataPort } = await import('../../apps/web/src/lib/supabase/client');
const { proxy } = await import('../../apps/web/src/proxy');

type Call = { path: string; body: unknown; credentials?: RequestCredentials; authorization: string | null };

function recorder(reply: (path: string) => Response) {
  const calls: Call[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null, credentials: init?.credentials, authorization: new Headers(init?.headers).get('authorization') });
    return reply(path);
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

function tokens(n: number) {
  return Response.json({ access_token: `access-${n}`, token_type: 'bearer', expires_in: 900, user: { id: USER, email: 'ana@example.com' } });
}

test('with both variables createDataPort returns the shared club-scoped CfDataPort', () => {
  assert.deepEqual(cfBackend, { apiUrl: 'https://api.clube.test', dataApiUrl: 'https://neon.test/rest/v1' });
  const cf = webCf();
  assert.ok(cf);
  const account = createDataPort();
  const club = createDataPort('club-1');
  assert.equal(account, cf.port(null));
  assert.equal(club, createDataPort('club-1'));
  assert.notEqual(account, club);
  assert.equal(account.auth, cf.auth);
  assert.equal(club.auth, cf.auth);
});

test('the web session hydrates from the refresh cookie and signs out through cf-api', async () => {
  const net = recorder((path) => (path === '/v1/auth/refresh' ? tokens(1) : new Response(null, { status: 204 })));
  const cf = createWebCfPorts({ apiUrl: 'https://api.clube.test', dataApiUrl: 'https://neon.test/rest/v1' }, { fetch: net.fetch });
  const seen: Array<[string, string | null]> = [];
  const stop = cf.auth.onChange((event, session) => seen.push([event, session?.userId ?? null]));
  assert.equal((await cf.auth.session())?.userId, USER);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(seen, [['INITIAL_SESSION', USER]]);
  await cf.auth.signOut('others');
  await cf.auth.signOut();
  stop();
  const { renewal_code } = net.calls[0].body as { renewal_code: string };
  assert.match(renewal_code, /^[\w-]{36}$/);
  assert.deepEqual(
    net.calls.map(({ path, body, credentials }) => ({ path, body, credentials })),
    [
      { path: '/v1/auth/refresh', body: { renewal_code }, credentials: 'include' },
      { path: '/v1/auth/logout', body: { scope: 'others', renewal_code }, credentials: 'include' },
      { path: '/v1/auth/logout', body: { scope: 'current', renewal_code }, credentials: 'include' },
    ],
  );
  assert.deepEqual(seen.at(-1), ['SIGNED_OUT', null]);
  cf.auth.close();
});

test('account deletion carries the bearer from the web session and the cookie', async () => {
  const net = recorder((path) => (path === '/v1/auth/refresh' ? tokens(2) : Response.json({ user_id: USER, outcome: 'deleted' })));
  const cf = createWebCfPorts({ apiUrl: 'https://api.clube.test', dataApiUrl: 'https://neon.test/rest/v1' }, { fetch: net.fetch });
  const result = await deleteCfAccount({ apiUrl: cf.backend.apiUrl, auth: cf.auth, platform: 'web', fetch: net.fetch });
  assert.equal(result.outcome, 'deleted');
  assert.deepEqual(net.calls.at(-1), { path: '/v1/auth/delete-account', body: {}, credentials: 'include', authorization: 'Bearer access-2' });
  cf.auth.close();
});

test('Cloudflare mode never sends a member to /verificar', async () => {
  const response = await proxy(new NextRequest('http://localhost/inicio'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('location'), null);
  assert.deepEqual(assurance, []);
});

test('account and club ports share one realtime connection per topic', async () => {
  await assertSharedTopics(USER, () => tokens(4), fetch =>
    createWebCfPorts({ apiUrl: 'https://api.clube.test', dataApiUrl: 'https://neon.test/rest/v1' }, { fetch }),
  );
});
