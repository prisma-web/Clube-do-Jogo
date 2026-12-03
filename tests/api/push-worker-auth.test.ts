import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

const savedSecret = process.env.CRON_SECRET;
let stored: string | null = null;
let reads = 0;

mock.module('../../apps/web/src/lib/server-secret', {
  exports: { serverSecret: async () => { reads += 1; return stored; } },
});
mock.module('../../apps/web/src/lib/supabase/admin', { exports: { createAdminClient: () => null } });

const route = import('../../apps/web/src/app/api/push/worker/route');

beforeEach(() => {
  stored = null;
  reads = 0;
  delete process.env.CRON_SECRET;
});
afterEach(() => {
  if (savedSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = savedSecret;
});

async function status(authorization?: string) {
  const { POST } = await route;
  return (await POST(new Request('https://clube.test/api/push/worker', { method: 'POST', headers: authorization ? { authorization } : {} }))).status;
}

test('refuses calls without a bearer token before reading any stored secret', async () => {
  stored = 'guardado';
  assert.equal(await status(), 401);
  assert.equal(await status('guardado'), 401);
  assert.equal(reads, 0);
});

test('refuses every token when no secret is configured', async () => {
  assert.equal(await status('Bearer qualquer'), 401);
});

test('accepts the environment secret or the stored one, and nothing else', async () => {
  process.env.CRON_SECRET = 'ambiente';
  stored = 'guardado';
  assert.equal(await status('Bearer ambiente'), 503);
  assert.equal(await status('Bearer guardado'), 503);
  assert.equal(await status('Bearer outro'), 401);
});
