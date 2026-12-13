import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, beforeEach, mock, test } from 'node:test';
import sharp from 'sharp';

const USER = '0d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f';
const OTHER = '9d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f';
let signedIn: string | null = USER;

mock.module('server-only', { exports: {} });
mock.module('../../apps/web/src/lib/supabase/server', { exports: { createClient: async () => ({}) } });
mock.module('../../apps/web/src/lib/request-user', { exports: { requestUserId: async () => signedIn } });

const saved = { ...process.env };
Object.assign(process.env, {
  MEDIA_S3_ENDPOINT: 'https://0123abcd.r2.cloudflarestorage.com',
  MEDIA_S3_REGION: 'auto',
  MEDIA_S3_ACCESS_KEY_ID: 'public-key',
  MEDIA_S3_SECRET_ACCESS_KEY: 'public-secret',
  MEDIA_PRIVATE_BUCKET: 'clubedojogo-private',
  MEDIA_PRIVATE_ACCESS_KEY_ID: 'private-key',
  MEDIA_PRIVATE_SECRET_ACCESS_KEY: 'private-secret',
});
after(() => {
  process.env = saved;
});

const storage = new Map<string, { body: Uint8Array; headers: Headers }>();
const requests: Request[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const request = new Request(input, init);
  requests.push(request);
  const url = new URL(request.url);
  if (url.origin !== 'https://0123abcd.r2.cloudflarestorage.com') return realFetch(input, init);
  const key = decodeURIComponent(url.pathname.replace(/^\/clubedojogo-private\//, ''));
  if (request.method === 'HEAD') return new Response(null, { status: storage.has(key) ? 200 : 404 });
  if (request.method === 'PUT') {
    storage.set(key, { body: new Uint8Array(await request.arrayBuffer()), headers: request.headers });
    return new Response(null, { status: 200 });
  }
  return new Response(null, { status: 405 });
}) as typeof fetch;
after(() => {
  globalThis.fetch = realFetch;
});

beforeEach(() => {
  signedIn = USER;
  requests.length = 0;
});

const upload = async (body: BodyInit, type = 'image/webp') => {
  const { POST } = await import('../../apps/web/src/app/api/media/note/route');
  return POST(new Request('http://localhost/api/media/note', { method: 'POST', headers: { 'content-type': type }, body }));
};
const urls = async (body: unknown) => {
  const { POST } = await import('../../apps/web/src/app/api/notes/image-urls/route');
  return POST(new Request('http://localhost/api/notes/image-urls', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
};
const pixels = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 10, g: 120, b: 200 } } });
const keyOf = (user: string, bytes: Uint8Array, ext: string) => `notes/${user}/${createHash('sha256').update(bytes).digest('hex')}.${ext}`;

test('an upload is stored privately under the author folder and answers a signed URL', async () => {
  const bytes = new Uint8Array(await pixels(800, 600).webp().toBuffer());
  const response = await upload(bytes);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const body = (await response.json()) as { key: string; url: string };
  assert.equal(body.key, keyOf(USER, bytes, 'webp'));
  const stored = storage.get(body.key);
  assert.ok(stored);
  assert.deepEqual(stored.body, bytes);
  assert.equal(stored.headers.get('cache-control'), 'private, max-age=31536000, immutable');
  assert.equal(stored.headers.get('content-type'), 'image/webp');
  assert.match(stored.headers.get('authorization') ?? '', /Credential=private-key\//);
  const signed = new URL(body.url);
  assert.equal(signed.origin + signed.pathname, `https://0123abcd.r2.cloudflarestorage.com/clubedojogo-private/${body.key}`);
  assert.equal(signed.searchParams.get('X-Amz-Expires'), '7200');
  assert.match(signed.searchParams.get('X-Amz-Credential') ?? '', /^private-key\//);
  const again = await upload(bytes);
  assert.equal(((await again.json()) as { key: string }).key, body.key);
  assert.equal(requests.filter((request) => request.method === 'PUT').length, 1, 'the same bytes are not sent twice');
});

test('GIFs keep their type; JPEG and PNG get their extension', async () => {
  const gif = new Uint8Array(await pixels(40, 30).gif().toBuffer());
  assert.equal(((await (await upload(gif, 'image/gif')).json()) as { key: string }).key, keyOf(USER, gif, 'gif'));
  const jpeg = new Uint8Array(await pixels(40, 30).jpeg().toBuffer());
  assert.equal(((await (await upload(jpeg, 'image/jpeg')).json()) as { key: string }).key, keyOf(USER, jpeg, 'jpg'));
});

test('uploads need a signed-in member and image bytes within the note limits', async () => {
  signedIn = null;
  assert.equal((await upload(new Uint8Array([1]))).status, 401);
  signedIn = USER;
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
  const refused = await upload(svg, 'image/png');
  assert.equal(refused.status, 400);
  assert.equal(((await refused.json()) as { error: string }).error, 'Use uma imagem PNG, JPEG, WebP ou GIF.');
  const wide = await upload(new Uint8Array(await pixels(2000, 100).png().toBuffer()), 'image/png');
  assert.equal(wide.status, 400);
  assert.equal(((await wide.json()) as { error: string }).error, 'A imagem passou de 1600 px. Escolha outra imagem.');
  assert.equal((await upload(new Uint8Array(1_200_000))).status, 413);
  assert.equal(requests.filter((request) => request.method === 'PUT').length, 0);
});

test('signed read URLs are given for the member own keys only, never cached', async () => {
  const own = `notes/${USER}/${'a'.repeat(64)}.webp`;
  const response = await urls({ keys: [own, own] });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const body = (await response.json()) as { urls: Record<string, string>; expiresAt: string };
  assert.deepEqual(Object.keys(body.urls), [own]);
  assert.equal(new URL(body.urls[own]).pathname, `/clubedojogo-private/${own}`);
  assert.ok(Date.parse(body.expiresAt) - Date.now() >= 60 * 60_000, 'a URL lives at least an hour after it is handed out');
  const later = (await (await urls({ keys: [own] })).json()) as { urls: Record<string, string> };
  assert.equal(later.urls[own], body.urls[own], 'within the hour the same URL comes back, so the browser cache holds');

  const foreign = await urls({ keys: [own, `notes/${OTHER}/${'a'.repeat(64)}.webp`] });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.headers.get('cache-control'), 'private, no-store');
  assert.equal(((await foreign.json()) as { urls?: unknown }).urls, undefined);
});

test('malformed or traversing keys are a bad request, and the route needs a session', async () => {
  for (const keys of [
    [`notes/${USER}/../${OTHER}/${'a'.repeat(64)}.webp`],
    [`notes/${USER}/${'a'.repeat(64)}.svg`],
    [`avatars/${USER}/${'a'.repeat(64)}.webp`],
    [],
    Array.from({ length: 101 }, () => `notes/${USER}/${'a'.repeat(64)}.webp`),
    'notes',
  ]) {
    const response = await urls({ keys });
    assert.equal(response.status, 400, JSON.stringify(keys).slice(0, 80));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
  signedIn = null;
  assert.equal((await urls({ keys: [`notes/${USER}/${'a'.repeat(64)}.webp`] })).status, 401);
});
