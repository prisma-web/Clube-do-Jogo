import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPublicCatalogApi, publicCatalogGame } from '../../apps/web/src/lib/public-catalog';
import { anonymousClientKey, clientAddress, limitAddress } from '../../apps/web/src/lib/rate-limit';

const GAME = '0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11';

test('signed out, only GET reads of the catalog reach the API', () => {
  for (const path of ['/api/discover', '/api/explore', '/api/explore/lists', '/api/explore/people', '/api/search', '/api/search/all', `/api/lists/${GAME}`, '/api/lists/not-a-uuid', `/api/profiles/${GAME}`, `/api/profiles/${GAME}/diary`, `/api/profiles/${GAME}/people`, '/api/platforms/search', `/api/games/${GAME}`, `/api/games/${GAME}/mugshots`, `/api/games/${GAME}/reviews`, `/api/games/${GAME}/lists`, `/api/catalog/games/${GAME}`]) {
    assert.equal(isPublicCatalogApi('GET', path), true, path);
    assert.equal(isPublicCatalogApi('HEAD', path), true, path);
    assert.equal(isPublicCatalogApi('POST', path), false, `POST ${path}`);
  }
  for (const path of [
    `/api/games/${GAME}/media`,
    `/api/games/${GAME}/notes`,
    `/api/games/${GAME}/reviews/1`,
    '/api/games/not-a-uuid/reviews',
    '/api/games/not-a-uuid',
    '/api/catalog/requests',
    '/api/catalog/games/not-a-uuid',
    `/api/catalog/games/${GAME}/media`,
    '/api/notes',
    '/api/discover/extra',
    '/api/explore/all',
    '/api/explore/friends',
    '/api/explore/lists/1',
    '/api/search/lists',
    '/api/lists',
    '/api/profiles',
    `/api/profiles/${GAME}/library`,
    `/api/lists/${GAME}/items`,
    '/api/searchx',
    '/api/local-catalog',
    '/api/push/subscribe',
  ])
    assert.equal(isPublicCatalogApi('GET', path), false, path);
});

test('a signed-out answer carries the catalog columns only', () => {
  const game = publicCatalogGame({
    id: GAME,
    title: 'Hades',
    duration_hours: 20,
    image_url: null,
    description: '',
    custom_club_id: null,
    created_by: 'someone',
    merged_into: null,
    winner_month: '2026-01',
  } as never);
  assert.deepEqual(Object.keys(game).sort(), ['custom_club_id', 'description', 'duration_hours', 'id', 'image_url', 'title']);
});

test('limits count an IPv4 address, or the /64 network of an IPv6 address', () => {
  assert.equal(limitAddress('203.0.113.7'), '203.0.113.7');
  assert.equal(limitAddress('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(limitAddress('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2::/64');
  assert.equal(limitAddress('2001:0db8:0001:0002::9'), '2001:db8:1:2::/64');
  assert.equal(limitAddress('[2001:db8:1:2::9]:443'), '2001:db8:1:2::/64');
  assert.equal(limitAddress('2001:db8::'), '2001:db8:0:0::/64');
  assert.equal(limitAddress('::1'), '0:0:0:0::/64');
  for (const bad of ['', 'garbage', '1:2:3:4:5:6:7:8:9', 'fe80::1::2', '<script>'])
    assert.equal(limitAddress(bad), 'unknown', bad);
});

test('the client address comes from x-real-ip, else the first x-forwarded-for hop', () => {
  assert.equal(clientAddress(new Headers({ 'x-real-ip': '198.51.100.1', 'x-forwarded-for': '10.0.0.1' })), '198.51.100.1');
  assert.equal(clientAddress(new Headers({ 'x-forwarded-for': '198.51.100.2, 10.0.0.1' })), '198.51.100.2');
  assert.equal(clientAddress(new Headers()), 'unknown');
});

test('the stored key is a keyed hash: 32 hex characters, stable per address and secret', async () => {
  const one = await anonymousClientKey('203.0.113.7', 'secret-a');
  assert.match(one, /^[0-9a-f]{32}$/);
  assert.equal(await anonymousClientKey('203.0.113.7', 'secret-a'), one);
  assert.notEqual(await anonymousClientKey('203.0.113.8', 'secret-a'), one);
  assert.notEqual(await anonymousClientKey('203.0.113.7', 'secret-b'), one);
});
