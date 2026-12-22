import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { NextRequest } from 'next/server';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
delete process.env.MAINTENANCE_MODE;

type CookieWrite = { name: string; value: string; options: { path: string; maxAge: number } };
type Session = { signedIn: boolean; nextLevel: 'aal1' | 'aal2'; refreshed: CookieWrite[] };

const fresh = (): Session => ({ signedIn: false, nextLevel: 'aal1', refreshed: [] });
let session = fresh();

mock.module('@supabase/ssr', {
  exports: {
    createServerClient: (_url: string, _key: string, options: { cookies: { setAll: (values: CookieWrite[]) => void } }) => ({
      auth: {
        getClaims: async () => {
          if (session.refreshed.length) options.cookies.setAll(session.refreshed);
          return { data: session.signedIn ? { claims: { sub: 'member' } } : null, error: null };
        },
        mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: session.nextLevel }, error: null }) },
      },
    }),
  },
});

const { proxy } = await import('../../apps/web/src/proxy');
const { MEMBER_HINT_COOKIE } = await import('../../apps/web/src/lib/member-hint');

const visit = (path: string, cookie?: string) =>
  proxy(new NextRequest(`https://clube.example${path}`, { headers: cookie ? { cookie } : {} }));

beforeEach(() => {
  session = fresh();
});

test('a visitor at / gets the landing page itself, not a redirect', async () => {
  const response = await visit('/');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-middleware-next'), '1');
});

test('a signed-in member at / goes straight to Início, and no shared cache keeps that answer', async () => {
  session.signedIn = true;
  for (const path of ['/', '/?utm_source=whatsapp']) {
    const response = await visit(path);
    assert.equal(response.status, 307, path);
    assert.equal(response.headers.get('location'), 'https://clube.example/inicio', path);
    assert.equal(response.headers.get('cache-control'), 'private, no-store', path);
  }
});

test('a member who still owes the second factor goes to /verificar, not Início', async () => {
  session.signedIn = true;
  session.nextLevel = 'aal2';
  const response = await visit('/');
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://clube.example/verificar?next=%2F');
});

test('session cookies refreshed while checking the member travel with the redirect', async () => {
  session.signedIn = true;
  session.refreshed = [{ name: 'sb-project-auth-token', value: 'refreshed-session', options: { path: '/', maxAge: 3600 } }];
  const response = await visit('/');
  assert.equal(response.headers.get('location'), 'https://clube.example/inicio');
  const cookie = response.cookies.get('sb-project-auth-token');
  assert.equal(cookie?.value, 'refreshed-session');
  assert.equal(cookie?.maxAge, 3600);
});

test('with Supabase sessions a stale member hint does not send a visitor away', async () => {
  const response = await visit('/', `${MEMBER_HINT_COOKIE}=1`);
  assert.equal(response.headers.get('x-middleware-next'), '1');
});

test('members still read /sobre, and shared links open where they point', async () => {
  session.signedIn = true;
  for (const path of ['/sobre', '/inicio', '/jogos/5f1b7a52-3d2e-4f3a-9a6b-0c8d7e6f5a41', '/perfil/ana', '/listas/x', '/convite/abc', '/c/noite-de-sexta']) {
    const response = await visit(path);
    assert.equal(response.headers.get('x-middleware-next'), '1', path);
    assert.equal(response.headers.get('location'), null, path);
  }
});
