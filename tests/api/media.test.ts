import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { catalogMediaPublicUrl, mediaConfig, mediaOrigins, mediaUrl } from '../../apps/web/src/lib/media-config';
import { AVATAR_IMAGE, CLUB_PICTURE_IMAGE, checkMediaImage, probeImage } from '../../packages/domain/src/media-image';
import { createMediaS3Client, validMediaKey } from '../../apps/web/src/lib/media-s3';

const env = {
  MEDIA_S3_ENDPOINT: 'https://0123abcd.r2.cloudflarestorage.com',
  MEDIA_S3_REGION: 'auto',
  MEDIA_S3_ACCESS_KEY_ID: 'test-key',
  MEDIA_S3_SECRET_ACCESS_KEY: 'test-secret',
  MEDIA_PUBLIC_BUCKET: 'clubedojogo-public',
  MEDIA_PUBLIC_URL: 'https://clubedojogo-img.example.com/',
};

test('media config needs every MEDIA_* value and safe URLs', () => {
  assert.deepEqual(mediaConfig(env), {
    endpoint: 'https://0123abcd.r2.cloudflarestorage.com',
    region: 'auto',
    accessKeyId: 'test-key',
    secretAccessKey: 'test-secret',
    bucket: 'clubedojogo-public',
    publicUrl: 'https://clubedojogo-img.example.com',
  });
  for (const key of Object.keys(env)) {
    if (key === 'MEDIA_S3_REGION') continue;
    assert.equal(mediaConfig({ ...env, [key]: '' }), null, key);
  }
  assert.equal(mediaConfig({ ...env, MEDIA_S3_REGION: undefined })?.region, 'auto');
  assert.equal(mediaConfig({ ...env, MEDIA_PUBLIC_BUCKET: 'Bad_Bucket' }), null);
  assert.equal(mediaConfig({ ...env, MEDIA_PUBLIC_URL: 'http://img.example.com' }), null, 'plain http only on loopback');
  assert.equal(mediaUrl('http://127.0.0.1:54381/storage/v1/object/public/media/'), 'http://127.0.0.1:54381/storage/v1/object/public/media');
  assert.equal(mediaUrl('https://user:pass@img.example.com'), null);
  assert.equal(mediaUrl('https://img.example.com/?x=1'), null);
});

test('catalog media defaults to MEDIA_PUBLIC_URL/catalog; an explicit CATALOG_MEDIA_PUBLIC_URL wins', () => {
  assert.equal(catalogMediaPublicUrl(env), 'https://clubedojogo-img.example.com/catalog');
  assert.equal(catalogMediaPublicUrl({ ...env, CATALOG_MEDIA_PUBLIC_URL: 'https://media.example.org/c' }), 'https://media.example.org/c');
  assert.equal(catalogMediaPublicUrl({}), null);
  assert.deepEqual(mediaOrigins(env), ['https://clubedojogo-img.example.com']);
  assert.deepEqual(mediaOrigins({ ...env, CATALOG_MEDIA_PUBLIC_URL: 'https://media.example.org/c' }), [
    'https://clubedojogo-img.example.com',
    'https://media.example.org',
  ]);
});

test('object keys are plain relative paths', () => {
  for (const key of ['catalog/covers/' + 'a'.repeat(64) + '.webp', 'avatars/u/x.png']) assert.equal(validMediaKey(key), true, key);
  for (const key of ['', '/a', 'a//b', 'a/../b', '../a', 'a b', 'a/', 'a?b', 'x'.repeat(513)]) assert.equal(validMediaKey(key), false, key);
});

const pixels = (width: number, height: number, alpha = false) =>
  sharp({ create: { width, height, channels: alpha ? 4 : 3, background: { r: 200, g: 40, b: 90, alpha: 0.5 } } });

test('the probe reads type and size from the bytes', async () => {
  const cases: Array<[string, Buffer, string, number, number]> = [
    ['png', await pixels(300, 200).png().toBuffer(), 'image/png', 300, 200],
    ['jpeg', await pixels(640, 480).jpeg().toBuffer(), 'image/jpeg', 640, 480],
    ['progressive jpeg', await pixels(33, 17).jpeg({ progressive: true }).toBuffer(), 'image/jpeg', 33, 17],
    ['lossy webp', await pixels(512, 384).webp({ quality: 80 }).toBuffer(), 'image/webp', 512, 384],
    ['lossless webp', await pixels(70, 90).webp({ lossless: true }).toBuffer(), 'image/webp', 70, 90],
    ['webp with alpha (VP8X)', await pixels(128, 64, true).webp({ quality: 70, alphaQuality: 50 }).toBuffer(), 'image/webp', 128, 64],
  ];
  for (const [name, bytes, type, width, height] of cases) assert.deepEqual(probeImage(bytes), { type, width, height }, name);
  assert.equal(probeImage(await pixels(10, 10).gif().toBuffer()), null, 'gif');
  assert.equal(probeImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null, 'svg');
  assert.equal(probeImage(new Uint8Array()), null);
});

test('uploads are checked against the avatar and club picture rules', async () => {
  const ok = await pixels(512, 512).webp({ quality: 80 }).toBuffer();
  assert.deepEqual(checkMediaImage(ok, AVATAR_IMAGE), { image: { type: 'image/webp', width: 512, height: 512 } });
  assert.match((checkMediaImage(await pixels(513, 100).webp().toBuffer(), AVATAR_IMAGE) as { problem: string }).problem, /512 px/);
  assert.match((checkMediaImage(new Uint8Array(AVATAR_IMAGE.maxBytes + 1), AVATAR_IMAGE) as { problem: string }).problem, /200 KB/);
  assert.match((checkMediaImage(Buffer.from('GIF89a....'), AVATAR_IMAGE) as { problem: string }).problem, /PNG, JPEG ou WebP/);
  assert.ok('image' in checkMediaImage(await pixels(1280, 720).jpeg().toBuffer(), CLUB_PICTURE_IMAGE));
});

test('the S3 client signs path-style requests and presigns with an expiry', async () => {
  const seen: Request[] = [];
  const client = createMediaS3Client(mediaConfig(env)!, {
    fetch: async (input) => {
      const request = input as Request;
      seen.push(request);
      if (request.method === 'HEAD') return new Response(null, { status: 404 });
      return new Response(null, { status: 200 });
    },
  });
  const key = 'avatars/0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11/' + 'a'.repeat(64) + '.webp';
  assert.equal(await client.head(key), null);
  await client.put(key, new Uint8Array([1, 2, 3]), { contentType: 'image/webp', sha256: 'f'.repeat(64) });
  const put = seen[1];
  assert.equal(put.method, 'PUT');
  assert.equal(put.url, `https://0123abcd.r2.cloudflarestorage.com/clubedojogo-public/${key}`);
  assert.match(put.headers.get('authorization') || '', /^AWS4-HMAC-SHA256 Credential=test-key\/\d{8}\/auto\/s3\/aws4_request/);
  assert.equal(put.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(put.headers.get('x-amz-content-sha256'), 'f'.repeat(64));
  const url = new URL(await client.presign(key, { expiresIn: 600 }));
  assert.equal(url.searchParams.get('X-Amz-Expires'), '600');
  assert.ok(url.searchParams.get('X-Amz-Signature'));
  await assert.rejects(client.presign(key, { expiresIn: 700_000 }));
  await assert.rejects(client.put('../x', new Uint8Array([1]), { contentType: 'image/webp' }), /Invalid media key/);
});

test('S3 errors carry the status and code, never the request', async () => {
  const client = createMediaS3Client(mediaConfig(env)!, {
    fetch: async () => new Response('<Error><Code>AccessDenied</Code><Message>x</Message></Error>', { status: 403 }),
  });
  await assert.rejects(client.put('a/b.webp', new Uint8Array([1]), { contentType: 'image/webp' }), (error: Error & { status?: number }) => {
    assert.equal(error.message, 'PUT failed: HTTP 403 AccessDenied');
    assert.equal(error.status, 403);
    return true;
  });
});
