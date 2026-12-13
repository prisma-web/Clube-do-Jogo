import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { mediaPrivateConfig, privateMediaOrigins } from '../../apps/web/src/lib/media-config';

mock.module('server-only', { exports: {} });
mock.module('../../apps/web/src/lib/supabase/server', { exports: { createClient: async () => ({}) } });
mock.module('../../apps/web/src/lib/request-user', { exports: { requestUserId: async () => '0d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f' } });

const env = {
  MEDIA_S3_ENDPOINT: 'https://0123abcd.r2.cloudflarestorage.com',
  MEDIA_S3_ACCESS_KEY_ID: 'public-key',
  MEDIA_S3_SECRET_ACCESS_KEY: 'public-secret',
  MEDIA_PUBLIC_BUCKET: 'clubedojogo-public',
  MEDIA_PRIVATE_BUCKET: 'clubedojogo-private',
};

test('the private bucket needs its own name and borrows the S3 keys unless it has its own', () => {
  assert.deepEqual(mediaPrivateConfig(env), {
    endpoint: 'https://0123abcd.r2.cloudflarestorage.com',
    region: 'auto',
    accessKeyId: 'public-key',
    secretAccessKey: 'public-secret',
    bucket: 'clubedojogo-private',
  });
  assert.equal(mediaPrivateConfig({ ...env, MEDIA_PRIVATE_ACCESS_KEY_ID: 'own', MEDIA_PRIVATE_SECRET_ACCESS_KEY: 'own-secret' })?.accessKeyId, 'own');
  assert.equal(mediaPrivateConfig({ ...env, MEDIA_PRIVATE_BUCKET: '' }), null);
  assert.equal(mediaPrivateConfig({ ...env, MEDIA_PRIVATE_BUCKET: 'clubedojogo-public' }), null, 'never the public bucket');
  assert.equal(mediaPrivateConfig({ ...env, MEDIA_PRIVATE_BUCKET: 'Bad_Bucket' }), null);
  assert.equal(mediaPrivateConfig({ ...env, MEDIA_S3_ENDPOINT: 'http://r2.example.com' }), null);
  assert.deepEqual(privateMediaOrigins(env), ['https://0123abcd.r2.cloudflarestorage.com']);
  assert.deepEqual(privateMediaOrigins({ ...env, MEDIA_PRIVATE_BUCKET: undefined }), []);
});

test('without the private bucket both note image routes answer 404', async () => {
  for (const name of Object.keys(env)) delete process.env[name];
  const upload = await import('../../apps/web/src/app/api/media/note/route');
  const read = await import('../../apps/web/src/app/api/notes/image-urls/route');
  const posted = await upload.POST(new Request('http://localhost/api/media/note', { method: 'POST', body: new Uint8Array([1]) }));
  assert.equal(posted.status, 404);
  const asked = await read.POST(new Request('http://localhost/api/notes/image-urls', { method: 'POST', body: '{"keys":[]}' }));
  assert.equal(asked.status, 404);
  assert.equal(asked.headers.get('cache-control'), 'private, no-store');
});
