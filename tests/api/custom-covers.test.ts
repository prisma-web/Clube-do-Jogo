import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, beforeEach, mock, test } from 'node:test';
import sharp from 'sharp';

const SECRET = 'segredo-do-cron';
const PUBLIC = 'https://clubedojogo-img.example.com';
const GAME = '6343f69b-69cc-4a4e-b2ed-6405a62f5c33';
const OTHER = '0d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f';
const md5 = (value: string) => createHash('md5').update(value).digest('hex');

let inline: { id: string; image_url: string }[] = [];
let links: unknown[] = [];
let linkAnswer: { data: unknown; error: unknown } = { data: true, error: null };
let filters: unknown[][] = [];
let cursor = '';

const query = {
  select: (...args: unknown[]) => (filters.push(['select', ...args]), query),
  not: (...args: unknown[]) => (filters.push(['not', ...args]), query),
  like: (...args: unknown[]) => (filters.push(['like', ...args]), query),
  gt: (_: string, id: string) => ((cursor = id), query),
  order: (...args: unknown[]) => (filters.push(['order', ...args]), query),
  limit: async (count: number) => ({ data: inline.filter(({ id }) => id > cursor).slice(0, count), error: null }),
};
mock.module('server-only', { exports: {} });
mock.module('../../apps/web/src/lib/server-secret', { exports: { serverSecret: async () => SECRET } });
mock.module('../../apps/web/src/lib/supabase/admin', {
  exports: {
    createAdminClient: () => ({
      from: (table: string) => (filters.push(['from', table]), query),
      rpc: async (name: string, args: unknown) => {
        links.push([name, args]);
        return linkAnswer;
      },
    }),
  },
});
const logged = mock.method(console, 'error', () => undefined);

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
let storageStatus = 200;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const request = new Request(input, init);
  const key = decodeURIComponent(new URL(request.url).pathname.replace(/^\/clubedojogo-public\//, ''));
  if (request.method === 'HEAD') return new Response(null, { status: stored.some((object) => object.key === key) ? 200 : 404 });
  if (storageStatus !== 200) return new Response(null, { status: storageStatus });
  stored.push({ key, body: new Uint8Array(await request.arrayBuffer()), type: request.headers.get('content-type') });
  return new Response(null, { status: 200 });
}) as typeof fetch;
after(() => {
  process.env = saved;
  globalThis.fetch = realFetch;
});
beforeEach(() => {
  inline = [];
  links = [];
  filters = [];
  stored.length = 0;
  storageStatus = 200;
  linkAnswer = { data: true, error: null };
  logged.mock.resetCalls();
});

const run = async (authorization = `Bearer ${SECRET}`) => {
  const { POST } = await import('../../apps/web/src/app/api/media/custom-covers/route');
  const response = await POST(new Request('https://clube.test/api/media/custom-covers', { method: 'POST', headers: { authorization } }));
  return [response.status, await response.json()] as const;
};
const image = async () => new Uint8Array(await sharp({ create: { width: 540, height: 720, channels: 3, background: '#336699' } }).webp().toBuffer());
const dataUrl = (bytes: Uint8Array) => `data:image/webp;base64,${Buffer.from(bytes).toString('base64')}`;

test('refuses anyone without the cron secret and touches nothing', async () => {
  assert.equal((await run('Bearer errado'))[0], 401);
  assert.deepEqual([filters, links, stored], [[], [], []]);
});

test('moves an inline cover to its file, byte for byte, and links it', async () => {
  const bytes = await image();
  inline = [{ id: GAME, image_url: dataUrl(bytes) }];
  assert.deepEqual(await run(), [200, { moved: 1, skipped: 0 }]);
  const key = `games/${GAME}/${createHash('sha256').update(bytes).digest('hex')}.webp`;
  assert.deepEqual(stored.map((object) => [object.key, object.type]), [[key, 'image/webp']]);
  assert.deepEqual(stored[0].body, bytes);
  assert.deepEqual(links, [['link_custom_game_cover', { target_game: GAME, inline_md5: md5(inline[0].image_url), cover_url: `${PUBLIC}/${key}` }]]);
  assert.deepEqual(filters.slice(0, 5), [
    ['from', 'games'],
    ['select', 'id, image_url'],
    ['not', 'custom_club_id', 'is', null],
    ['like', 'image_url', 'data:%'],
    ['order', 'id'],
  ], 'only inline covers of custom games are read');
});

test('a broken cover stays where it is and does not stop the next one', async () => {
  inline = [{ id: OTHER, image_url: 'data:image/webp;base64,AAAA' }, { id: GAME, image_url: dataUrl(await image()) }];
  assert.deepEqual(await run(), [200, { moved: 1, skipped: 1 }]);
  assert.equal(links.length, 1);
});

test('any number of broken covers does not keep a good one waiting', async () => {
  const broken = Array.from({ length: 60 }, (_, index) => ({ id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`, image_url: 'data:image/webp;base64,AAAA' }));
  inline = [...broken, { id: GAME, image_url: dataUrl(await image()) }];
  assert.deepEqual(await run(), [200, { moved: 1, skipped: 60 }]);
});

test('one run moves at most 50 covers and the next one finishes', async () => {
  const cover = dataUrl(await image());
  inline = Array.from({ length: 55 }, (_, index) => ({ id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`, image_url: cover }));
  assert.deepEqual(await run(), [200, { moved: 50, skipped: 0 }]);
  inline = inline.slice(50);
  assert.deepEqual(await run(), [200, { moved: 5, skipped: 0 }]);
});

test('a cover changed meanwhile counts as skipped', async () => {
  inline = [{ id: GAME, image_url: dataUrl(await image()) }];
  linkAnswer = { data: false, error: null };
  assert.deepEqual(await run(), [200, { moved: 0, skipped: 1 }]);
});

test('a storage or database failure fails the run and never links a missing file', async () => {
  inline = [{ id: GAME, image_url: dataUrl(await image()) }];
  storageStatus = 403;
  assert.equal((await run())[0], 500);
  assert.deepEqual(links, []);
  storageStatus = 200;
  linkAnswer = { data: null, error: { code: 'PGRST202', message: 'missing function' } };
  assert.equal((await run())[0], 500);
});
