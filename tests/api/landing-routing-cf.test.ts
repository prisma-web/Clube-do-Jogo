import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NextRequest } from 'next/server';

process.env.NEXT_PUBLIC_CF_API_URL = 'https://api.clube.example';
process.env.NEXT_PUBLIC_NEON_DATA_API_URL = 'https://data.clube.example/rest/v1';
delete process.env.MAINTENANCE_MODE;

const { cfBackend } = await import('../../apps/web/src/lib/cf-backend');
const { proxy } = await import('../../apps/web/src/proxy');
const { MEMBER_HINT_COOKIE, memberHintCookie } = await import('../../apps/web/src/lib/member-hint');

const visit = (path: string, cookie?: string) =>
  proxy(new NextRequest(`https://clube.example${path}`, { headers: cookie ? { cookie } : {} }));

const hint = memberHintCookie(true).split(';')[0];

test('the test runs in Cloudflare mode, where the session cookie lives on the API host', () => {
  assert.ok(cfBackend);
  assert.equal(hint, `${MEMBER_HINT_COOKIE}=1`);
});

test('in Cloudflare mode a member hint at / goes to Início before any landing byte is sent', async () => {
  const response = await visit('/', `${hint}; outra=1`);
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://clube.example/inicio');
});

test('in Cloudflare mode a visitor, or a cleared hint, gets the landing', async () => {
  for (const cookie of [undefined, `${MEMBER_HINT_COOKIE}=`, `${MEMBER_HINT_COOKIE}=0`]) {
    const response = await visit('/', cookie);
    assert.equal(response.headers.get('x-middleware-next'), '1', String(cookie));
  }
});

test('in Cloudflare mode the hint only decides /', async () => {
  for (const path of ['/sobre', '/inicio', '/convite/abc', '/jogos']) {
    const response = await visit(path, hint);
    assert.equal(response.headers.get('x-middleware-next'), '1', path);
  }
});
