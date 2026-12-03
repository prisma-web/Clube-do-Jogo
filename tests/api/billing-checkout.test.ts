import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';

const touched: string[] = [];
const refuse = (table: string) => {
  touched.push(table);
  throw new Error(`unexpected query on ${table}`);
};

mock.module('../../apps/web/src/lib/supabase/server', { exports: { createClient: async () => ({ from: refuse }) } });
mock.module('../../apps/web/src/lib/supabase/admin', { exports: { createAdminClient: () => ({ from: refuse }) } });
mock.module('../../apps/web/src/lib/request-user', { exports: { requestUserId: async () => 'buyer' } });

const environment = { STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY, BILLING_ENABLED: process.env.BILLING_ENABLED };
process.env.STRIPE_SECRET_KEY = 'sk_test_fixture';
process.env.BILLING_ENABLED = 'true';
after(() => {
  for (const [key, value] of Object.entries(environment))
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
});

test('a club theme can no longer be bought, and no order is created', async () => {
  const { POST } = await import('../../apps/web/src/app/api/billing/checkout/route');
  const response = await POST(new Request('http://localhost/api/billing/checkout', {
    method: 'POST',
    body: JSON.stringify({
      clubId: '00000000-0000-4000-8000-000000000001',
      product: 'theme',
      themeId: 'deluxe',
      requestId: '6f1d2c8e-4b7a-4f0e-9c3d-2a1b0c9d8e7f',
    }),
  }));
  assert.equal(response.status, 410);
  assert.match((await response.json()).error, /Temas de clube não são mais vendidos/);
  assert.deepEqual(touched, []);
});
