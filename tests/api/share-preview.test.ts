import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { NextRequest } from 'next/server';
import { SHARE_IMAGE_SIZE, sharePages } from '@clube-do-jogo/domain';

mock.module('server-only', { exports: {} });
mock.module('@supabase/ssr', {
  exports: {
    createServerClient: () => ({
      auth: { getClaims: async () => ({ data: { claims: null }, error: null }) },
      rpc: async () => ({ data: 'unauthenticated', error: null }),
    }),
  },
});

const { proxy } = await import('../../apps/web/src/proxy');
const { isShareImageApi, parseShareImage, shareImagePath, shareTarget } = await import('../../apps/web/src/lib/share-preview/path');
const { SHARE_FAN_MAX, SHARE_WALL_COVERS, shareFan, sharePortrait, sharePortraitFan, shareWall } = await import('../../apps/web/src/lib/share-preview/composition');
const { neutralSharePage, shareMetadata, withinTime } = await import('../../apps/web/src/lib/share-preview/metadata');
const { shareImageAllowed } = await import('../../apps/web/src/lib/share-preview/images');

const ID = '0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11';
const { width: W, height: H } = SHARE_IMAGE_SIZE;

test('the image path takes only a known kind, a valid id and a short version', () => {
  assert.deepEqual(parseShareImage(['perfil', ID.toUpperCase(), '1abc.jpg']), { kind: 'perfil', id: ID, version: '1abc' });
  assert.deepEqual(parseShareImage(['clube', 'clube-indie', 'x.jpg']), { kind: 'clube', id: 'clube-indie', version: 'x' });
  assert.deepEqual(parseShareImage(['site', 'buscar', '1.jpg']), { kind: 'site', id: 'buscar', version: '1' });
  for (const parts of [
    ['perfil', 'ana', 'x.jpg'],
    ['jogo', ID, 'x.png'],
    ['jogo', ID, 'x.jpg', 'extra'],
    ['site', 'admin', 'x.jpg'],
    ['clube', 'Clube-Indie', 'x.jpg'],
    ['clube', '..', 'x.jpg'],
    ['clube', 'a'.repeat(65), 'x.jpg'],
    ['url', 'https:', 'x.jpg'],
    ['constructor', ID, 'x.jpg'],
    ['lista', ID, `${'a'.repeat(33)}.jpg`],
    ['lista', ID, 'a-b.jpg'],
  ])
    assert.equal(parseShareImage(parts), null, parts.join('/'));
  assert.equal(shareTarget('__proto__', ID), null);
  assert.equal(shareImagePath({ kind: 'lista', id: ID }, '1f'), `/api/og/lista/${ID}/1f.jpg`);
});

test('signed-out crawlers reach the image route, and nothing else under it', async () => {
  const path = `/api/og/perfil/${ID}/1abc.jpg`;
  assert.equal(isShareImageApi('GET', path), true);
  assert.equal(isShareImageApi('HEAD', path), true);
  assert.equal(isShareImageApi('POST', path), false);
  assert.equal(isShareImageApi('GET', '/api/og/perfil/ana/1.jpg'), false);
  assert.equal(isShareImageApi('GET', '/api/ogx/perfil'), false);
  const call = (method: string, url: string) => proxy(new NextRequest(`http://localhost${url}`, { method, headers: { 'user-agent': 'facebookexternalhit/1.1' } }));
  assert.notEqual((await call('GET', path)).status, 401);
  assert.equal((await call('POST', path)).status, 401);
  assert.equal((await call('GET', '/api/og/qualquer/coisa')).status, 401);
});

test('every cover of a fan has the same size and stays inside the picture', () => {
  for (let count = 1; count <= SHARE_FAN_MAX; count += 1) {
    const poses = shareFan(count);
    assert.equal(poses.length, count);
    assert.equal(new Set(poses.map(({ width, height }) => `${width}x${height}`)).size, 1);
    assert.ok(Math.abs(poses[0].width / poses[0].height - 2 / 3) < 0.01);
    for (const pose of poses) {
      assert.ok(pose.x >= 0 && pose.x + pose.width <= W, `${count} x ${pose.x}`);
      assert.ok(pose.y >= 0 && pose.y + pose.height <= H, `${count} y ${pose.y}`);
    }
    const middle = poses.reduce((sum, { x, width }) => sum + x + width / 2, 0) / count;
    assert.ok(Math.abs(middle - W / 2) < 1, `${count} centred`);
  }
  assert.equal(shareFan(60).length, SHARE_FAN_MAX);
  assert.deepEqual(shareFan(0), []);
  assert.equal(shareFan(1)[0].tilt, 0);
});

test('the favourites flank the portrait symmetrically, one of an odd count rises behind it', () => {
  for (let count = 0; count <= 4; count += 1) {
    const poses = sharePortraitFan(count);
    assert.equal(poses.length, count);
    const centres = poses.map(({ x, width }) => x + width / 2 - W / 2).sort((a, b) => a - b);
    assert.deepEqual(centres.map((value) => Math.round(value) || 0), centres.map((value) => 0 - Math.round(value) || 0).reverse(), `${count}`);
    for (const pose of poses) assert.ok(pose.x >= 0 && pose.x + pose.width <= W && pose.y >= 0 && pose.y + pose.height <= H, `${count}`);
  }
  const crown = sharePortraitFan(1)[0];
  assert.ok(crown.y + crown.height > sharePortrait.y - sharePortrait.radius && crown.y < sharePortrait.y - sharePortrait.radius);
  assert.equal(sharePortraitFan(9).length, 4);
});

test('the wall covers the whole picture with same-size tiles', () => {
  const tiles = shareWall();
  assert.equal(tiles.length, SHARE_WALL_COVERS);
  assert.equal(new Set(tiles.map(({ width, height }) => `${width}x${height}`)).size, 1);
  const corners = tiles.flatMap(({ width, height, matrix: [a, b, c, d, e, f] }) =>
    [[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]),
  );
  assert.ok(Math.min(...corners.map(([x]) => x)) < 0 && Math.max(...corners.map(([x]) => x)) > W);
  assert.ok(Math.min(...corners.map(([, y]) => y)) < 0 && Math.max(...corners.map(([, y]) => y)) > H);
});

test('metadata carries absolute URLs, the image size, the locale and the large card', () => {
  const metadata = shareMetadata('https://clubedojogo.example', {
    path: `/listas/${ID}`,
    text: { title: 'Terror de PS1', description: '12 jogos escolhidos por Bruno', alt: 'Capas da lista Terror de PS1' },
    image: `/api/og/lista/${ID}/1f.jpg`,
    tab: 'Terror de PS1',
  });
  const url = `https://clubedojogo.example/listas/${ID}`;
  const image = `https://clubedojogo.example/api/og/lista/${ID}/1f.jpg`;
  assert.equal(metadata.title, 'Terror de PS1');
  assert.deepEqual(metadata.alternates, { canonical: url });
  assert.deepEqual(metadata.openGraph, {
    type: 'website',
    locale: 'pt_BR',
    siteName: 'Clube do Jogo',
    url,
    title: 'Terror de PS1',
    description: '12 jogos escolhidos por Bruno',
    images: [{ url: image, width: 1200, height: 630, alt: 'Capas da lista Terror de PS1', type: 'image/jpeg' }],
  });
  assert.deepEqual(metadata.twitter, {
    card: 'summary_large_image',
    title: 'Terror de PS1',
    description: '12 jogos escolhidos por Bruno',
    images: [{ url: image, alt: 'Capas da lista Terror de PS1' }],
  });
});

test('a neutral page is the site card and keeps the tab title of the layout', () => {
  const metadata = shareMetadata('https://clubedojogo.example', neutralSharePage(`/perfil/${ID}`, '/api/og/site/inicio/1.jpg'));
  assert.equal(metadata.title, undefined);
  assert.equal(metadata.description, sharePages.inicio.description);
  assert.equal((metadata.openGraph as { title: string }).title, 'Clube do Jogo');
});

test('slow or failing reads give up and leave the plain title', async () => {
  assert.equal(await withinTime(() => new Promise((resolve) => setTimeout(() => resolve('late'), 200)), 20), null);
  const quiet = mock.method(console, 'error', () => undefined);
  assert.equal(await withinTime(() => Promise.reject(new Error('fora do ar')), 100), null);
  quiet.mock.restore();
  assert.equal(await withinTime(async () => 'ok', 100), 'ok');
});

test('images come only from the hosts the app already shows, over https', () => {
  assert.equal(shareImageAllowed('https://images.igdb.com/igdb/image/upload/t_cover_big/co1.jpg'), true);
  for (const url of [
    'http://images.igdb.com/igdb/image/upload/t_cover_big/co1.jpg',
    'https://evil.example/co1.jpg',
    'https://user:pass@images.igdb.com/co1.jpg',
    'https://images.igdb.com.evil.example/co1.jpg',
    'file:///etc/passwd',
    'http://169.254.169.254/latest/meta-data',
    'não é url',
  ])
    assert.equal(shareImageAllowed(url), false, url);
});
