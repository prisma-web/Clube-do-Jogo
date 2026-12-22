import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

type Verified = { data: { claims: { sub: string } } | null; error: Error | null };
const MEMBER: Verified = { data: { claims: { sub: 'member-1' } }, error: null };
const NO_SESSION: Verified = { data: null, error: null };
const AUTH_DOWN: Verified = { data: null, error: Object.assign(new Error('JWKS 503'), { status: 503 }) };
let verified: Verified = NO_SESSION;

const auth = () => ({ auth: { getClaims: async () => verified } });
mock.module('@supabase/ssr', { exports: { createServerClient: auth } });
mock.module('@supabase/supabase-js', { exports: { createClient: auth } });
mock.module('../../apps/web/src/lib/rate-limit', {
  exports: { anonymousGate: async () => 'ok', apiGate: async () => 'ok', apiGateLimit: () => null },
});

const { NextRequest } = await import('next/server');
const { proxy } = await import('../../apps/web/src/proxy');

const SESSION_COOKIE = 'clube-tema=noite; sb-abcd-auth-token.0=base64-eyJhY2Nlc3NfdG9rZW4iOiJtZW1iZXIifQ';
const SHARED_PAGES = ['/api/explore', '/api/discover?source=rated&offset=24', '/api/search?q=hades'];

async function destination(path: string, headers: Record<string, string> = {}) {
  const response = await proxy(new NextRequest(`https://clube.test${path}`, { headers }));
  assert.ok(response.status < 300, `${path} reaches the route`);
  return new URL(response.headers.get('x-middleware-rewrite') ?? `https://clube.test${path}`);
}

const withParam = (path: string, param: string) => `${path}${path.includes('?') ? '&' : '?'}${param}`;

beforeEach(() => {
  verified = NO_SESSION;
});

test('a visitor with no credentials reaches the shared copy of a catalog page, keeping its query', async () => {
  for (const path of SHARED_PAGES) {
    const url = await destination(path, { cookie: 'clube-tema=noite' });
    assert.deepEqual(url.searchParams.getAll('anonymous'), ['1'], path);
    for (const [key, value] of new URL(`https://clube.test${path}`).searchParams) assert.equal(url.searchParams.get(key), value, `${path} ${key}`);
    assert.deepEqual((await destination(withParam(path, 'anonymous=0&anonymous=x'))).searchParams.getAll('anonymous'), ['1'], path);
  }
  for (const path of ['/api/search/all?q=hades', '/api/games/0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11', '/api/platforms/search?q=switch'])
    assert.equal((await destination(path)).searchParams.has('anonymous'), false, path);
});

test('a session cookie whose verification fails never reaches the shared copy', async () => {
  verified = AUTH_DOWN;
  for (const path of SHARED_PAGES)
    for (const asked of [path, withParam(path, 'anonymous=1')]) {
      const url = await destination(asked, { cookie: SESSION_COOKIE });
      assert.equal(url.searchParams.has('anonymous'), false, asked);
    }
});

test('a member asking for the shared copy by hand reaches the private page instead', async () => {
  verified = MEMBER;
  for (const path of SHARED_PAGES)
    for (const headers of [{ cookie: SESSION_COOKIE }, { authorization: 'Bearer member-token' }]) {
      const asked = withParam(path, 'anonymous=1');
      const url = await destination(asked, headers);
      assert.equal(url.searchParams.has('anonymous'), false, `${asked} ${Object.keys(headers)}`);
      for (const [key, value] of new URL(`https://clube.test${path}`).searchParams) assert.equal(url.searchParams.get(key), value, `${asked} ${key}`);
    }
});

test('a request already carrying the shared copy marker goes through without another rewrite', async () => {
  for (const path of SHARED_PAGES) {
    const response = await proxy(new NextRequest(`https://clube.test${withParam(path, 'anonymous=1')}`));
    assert.equal(response.headers.get('x-middleware-rewrite'), null, path);
  }
});
