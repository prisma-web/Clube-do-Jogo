import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { NextRequest } from 'next/server';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';

const supabaseCalls: string[] = [];

mock.module('@supabase/ssr', {
  exports: {
    createServerClient: () => ({
      auth: {
        getClaims: async () => {
          supabaseCalls.push('getClaims');
          return { data: { claims: { sub: 'member' } }, error: null };
        },
        mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }) },
      },
      rpc: async () => {
        supabaseCalls.push('rpc');
        return { data: null, error: { code: 'P0001', message: 'clube_frozen' } };
      },
    }),
  },
});

const { proxy } = await import('../../apps/web/src/proxy');

const call = (method: string, path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`http://localhost${path}`, { method, headers }));

beforeEach(() => {
  supabaseCalls.length = 0;
  process.env.MAINTENANCE_MODE = 'true';
});

function assertTemporary(response: Response) {
  assert.equal(response.status, 503);
  assert.match(response.headers.get('Retry-After') ?? '', /^[1-9]\d*$/);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
}

test('under maintenance every page answers a Portuguese 503 without touching Supabase', async () => {
  for (const [method, path] of [['GET', '/'], ['GET', '/inicio'], ['GET', '/auth/callback?code=abc'], ['POST', '/c/clube/jogo-do-mes'], ['GET', '/api-docs']]) {
    const response = await call(method, path);
    assertTemporary(response);
    assert.match(response.headers.get('Content-Type') ?? '', /^text\/html; charset=utf-8$/i, path);
    const html = await response.text();
    assert.match(html, /<html lang="pt-BR">/);
    assert.match(html, /manutenção/);
  }
  assert.deepEqual(supabaseCalls, []);
});

test('under maintenance /api answers a JSON 503, including routes the gate lets through', async () => {
  const paths = [['GET', '/api/search?q=hades'], ['POST', '/api/catalog/requests'], ['POST', '/api/billing/webhook'], ['POST', '/api/push/worker'], ['GET', '/api/explore/trending'], ['POST', '/api/media/custom-covers'], ['GET', '/api/invites/abc'], ['GET', '/api/healthz'], ['GET', '/api/health/deep']];
  for (const [method, path] of paths) {
    const response = await call(method, path, { authorization: 'Bearer token' });
    assertTemporary(response);
    assert.match(response.headers.get('Content-Type') ?? '', /^application\/json/, path);
    assert.match((await response.json()).error, /manutenção/);
  }
  assert.deepEqual(supabaseCalls, []);
});

test('under maintenance /api/health still reaches its handler', async () => {
  for (const path of ['/api/health', '/api/health?ready=1']) {
    const response = await call('GET', path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-middleware-next'), '1');
  }
});

test('anything but "true" leaves maintenance off', async () => {
  for (const value of [undefined, '', 'false', '0']) {
    if (value === undefined) delete process.env.MAINTENANCE_MODE;
    else process.env.MAINTENANCE_MODE = value;
    supabaseCalls.length = 0;
    const page = await call('GET', '/inicio');
    assert.equal(page.status, 200, String(value));
    assert.equal(page.headers.get('x-middleware-next'), '1');
    assert.equal((await call('GET', '/api/search?q=hades')).status, 403, 'a frozen gate without maintenance looks like an expired session');
    assert.deepEqual(supabaseCalls, ['getClaims', 'getClaims', 'rpc']);
  }
});
