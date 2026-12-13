import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GALLERY_PREFETCH, prefetchHead, prefetchWindow, VIEWER_PREFETCH_RADIUS } from '../../apps/mobile/src/ui/prefetch-window';

const shots = Array.from({ length: 60 }, (_, index) => `https://media.example.net/catalog/screenshots/${String(index).padStart(64, '0')}.webp`);

test('the game page prefetches only the first shots of a 60-image gallery', () => {
  assert.deepEqual(prefetchHead(shots), shots.slice(0, GALLERY_PREFETCH));
  assert.equal(GALLERY_PREFETCH <= 4, true);
  assert.deepEqual(prefetchHead(shots.slice(0, 2)), shots.slice(0, 2));
  assert.deepEqual(prefetchHead([]), []);
});

test('the viewer prefetches the open image and its neighbours only', () => {
  assert.deepEqual(prefetchWindow(shots, 10, VIEWER_PREFETCH_RADIUS), shots.slice(9, 12));
  assert.deepEqual(prefetchWindow(shots, 0, 1), shots.slice(0, 2));
  assert.deepEqual(prefetchWindow(shots, 59, 1), shots.slice(58, 60));
});

test('out-of-range or broken indexes stay inside the list', () => {
  assert.deepEqual(prefetchWindow(shots, 99, 1), shots.slice(58, 60));
  assert.deepEqual(prefetchWindow(shots, -4, 1), shots.slice(0, 2));
  assert.deepEqual(prefetchWindow(shots, Number.NaN, 1), shots.slice(0, 2));
  assert.deepEqual(prefetchWindow([], 3, 1), []);
  assert.deepEqual(prefetchWindow(['only'], 0, 1), ['only']);
});
