import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { NextRequest } from 'next/server';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
delete process.env.MAINTENANCE_MODE;

let signedIn = false;

mock.module('@supabase/ssr', {
  exports: {
    createServerClient: () => ({
      auth: {
        getClaims: async () => ({ data: signedIn ? { claims: { sub: 'member' } } : null, error: null }),
        mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }) },
      },
    }),
  },
});

const { proxy } = await import('../../apps/web/src/proxy');
const { MEMBER_HINT_COOKIE } = await import('../../apps/web/src/lib/member-hint');

const visit = (path: string, cookie?: string) =>
  proxy(new NextRequest(`https://clube.example${path}`, { headers: cookie ? { cookie } : {} }));

beforeEach(() => {
  signedIn = false;
});

test('a visitor at / gets the landing page itself, not a redirect', async () => {
  const response = await visit('/');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-middleware-next'), '1');
});

test('a signed-in member at / goes straight to Início', async () => {
  signedIn = true;
  for (const path of ['/', '/?utm_source=whatsapp']) {
    const response = await visit(path);
    assert.equal(response.status, 307, path);
    assert.equal(response.headers.get('location'), 'https://clube.example/inicio', path);
  }
});

test('with Supabase sessions a stale member hint does not send a visitor away', async () => {
  const response = await visit('/', `${MEMBER_HINT_COOKIE}=1`);
  assert.equal(response.headers.get('x-middleware-next'), '1');
});

test('members still read /sobre, and shared links open where they point', async () => {
  signedIn = true;
  for (const path of ['/sobre', '/inicio', '/jogos/5f1b7a52-3d2e-4f3a-9a6b-0c8d7e6f5a41', '/perfil/ana', '/listas/x', '/convite/abc', '/c/noite-de-sexta']) {
    const response = await visit(path);
    assert.equal(response.headers.get('x-middleware-next'), '1', path);
    assert.equal(response.headers.get('location'), null, path);
  }
});
