import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { NextRequest } from 'next/server';

delete process.env.NEXT_PUBLIC_CF_API_URL;
process.env.NEXT_PUBLIC_NEON_DATA_API_URL = 'https://neon.test/rest/v1';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';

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
    createBrowserClient: () => ({ auth: { kind: 'supabase' }, from: () => null }),
  },
});

const { cfBackend } = await import('../../apps/web/src/lib/cf-backend');
const { webCf } = await import('../../apps/web/src/lib/cf-ports');
const { createDataPort } = await import('../../apps/web/src/lib/supabase/client');
const { createClient } = await import('../../apps/web/src/lib/supabase/browser');
const { proxy } = await import('../../apps/web/src/proxy');

test('without NEXT_PUBLIC_CF_API_URL the web stays on Supabase', () => {
  assert.equal(cfBackend, null);
  assert.equal(webCf(), null);
  const port = createDataPort();
  assert.equal(port.database, createClient());
  assert.equal('getAccessToken' in port.auth, false);
});

test('without Cloudflare a member who owes a second factor is still sent to /verificar', async () => {
  const response = await proxy(new NextRequest('http://localhost/inicio'));
  assert.equal(response.status, 307);
  assert.match(response.headers.get('location') ?? '', /\/verificar\?next=%2Finicio$/);
  assert.deepEqual(assurance, ['asked']);
});
