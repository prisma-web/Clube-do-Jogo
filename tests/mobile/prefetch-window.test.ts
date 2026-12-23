import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GALLERY_PREFETCH, nearPage, prefetchHead } from '../../apps/mobile/src/ui/prefetch-window';

const shots = Array.from({ length: 60 }, (_, index) => `https://media.example.net/catalog/screenshots/${String(index).padStart(64, '0')}.webp`);

test('the game page prefetches only the first shots of a 60-image gallery', () => {
  assert.deepEqual(prefetchHead(shots), shots.slice(0, GALLERY_PREFETCH));
  assert.equal(GALLERY_PREFETCH <= 4, true);
  assert.deepEqual(prefetchHead(shots.slice(0, 2)), shots.slice(0, 2));
  assert.deepEqual(prefetchHead([]), []);
});

test('the viewer loads the originals of the open image and its neighbours only', () => {
  const loaded = (open: number) => shots.flatMap((_, page) => (nearPage(page, open) ? [page] : []));
  assert.deepEqual(loaded(10), [9, 10, 11]);
  assert.deepEqual(loaded(0), [0, 1]);
  assert.deepEqual(loaded(59), [58, 59]);
});
