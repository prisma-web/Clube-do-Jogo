import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, beforeEach, mock, test } from 'node:test';
import sharp from 'sharp';

const USER = '0d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f';
const PUBLIC = 'https://clubedojogo-img.example.com';

mock.module('server-only', { exports: {} });
mock.module('../../apps/web/src/lib/supabase/server', { exports: { createClient: async () => ({}) } });
mock.module('../../apps/web/src/lib/request-user', { exports: { requestUserId: async () => USER } });

const saved = { ...process.env };
Object.assign(process.env, {
  MEDIA_S3_ENDPOINT: 'https://0123abcd.r2.cloudflarestorage.com',
  MEDIA_S3_REGION: 'auto',
  MEDIA_S3_ACCESS_KEY_ID: 'public-key',
  MEDIA_S3_SECRET_ACCESS_KEY: 'public-secret',
  MEDIA_PUBLIC_BUCKET: 'clubedojogo-public',
  MEDIA_PUBLIC_URL: PUBLIC,
});

const stored: { key: string; body: Uint8Array; type: string | null }[] = [];
let refuseVariants = false;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const request = new Request(input, init);
  const key = decodeURIComponent(new URL(request.url).pathname.replace(/^\/clubedojogo-public\//, ''));
  if (request.method === 'HEAD') return new Response(null, { status: stored.some((object) => object.key === key) ? 200 : 404 });
  if (refuseVariants && /\.w\d+\.webp$/.test(key)) return new Response(null, { status: 403 });
  stored.push({ key, body: new Uint8Array(await request.arrayBuffer()), type: request.headers.get('content-type') });
  return new Response(null, { status: 200 });
}) as typeof fetch;
after(() => {
  process.env = saved;
  globalThis.fetch = realFetch;
});
beforeEach(() => {
  stored.length = 0;
  refuseVariants = false;
});

const upload = async (body: Uint8Array<ArrayBuffer>) => {
  const { POST } = await import('../../apps/web/src/app/api/media/avatar/route');
  return POST(new Request('http://localhost/api/media/avatar', { method: 'POST', body }));
};
const photo = async () =>
  new Uint8Array(await sharp({ create: { width: 512, height: 384, channels: 3, background: '#336699' } }).jpeg().toBuffer());

test('an uploaded avatar is stored with its small WebP files, before the address is answered', async () => {
  const bytes = await photo();
  const base = `avatars/${USER}/${createHash('sha256').update(bytes).digest('hex')}`;
  const response = await upload(bytes);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { url: `${PUBLIC}/${base}.jpg` });
  assert.deepEqual(stored.map(({ key, type }) => [key, type]), [
    [`${base}.w160.webp`, 'image/webp'],
    [`${base}.w320.webp`, 'image/webp'],
    [`${base}.jpg`, 'image/jpeg'],
  ]);
  assert.deepEqual(stored[2].body, bytes);
  const small = await sharp(stored[0].body).metadata();
  assert.equal(Math.min(small.width, small.height), 160);
});

test('a failed small file does not lose the photo', async () => {
  refuseVariants = true;
  const logged = mock.method(console, 'error', () => {});
  const response = await upload(await photo());
  logged.mock.restore();
  assert.equal(response.status, 200);
  assert.equal(logged.mock.callCount(), 1);
  assert.deepEqual(stored.map(({ type }) => type), ['image/jpeg']);
});
