import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NOTE_THUMB_FALLBACK_ASPECT,
  NOTE_THUMB_HEIGHT,
  imageSizeFromDataUrl,
  isNearEnd,
  noteImageGallery,
  noteThumbAspect,
  noteThumbSize,
} from '../../apps/mobile/src/features/notes/note-thumb';

const dataUrl = (mime: string, bytes: number[]) => `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
const be16 = (value: number) => [(value >> 8) & 255, value & 255];
const be32 = (value: number) => [(value >>> 24) & 255, (value >> 16) & 255, (value >> 8) & 255, value & 255];
const le16 = (value: number) => [value & 255, (value >> 8) & 255];
const le24 = (value: number) => [value & 255, (value >> 8) & 255, (value >> 16) & 255];
const ascii = (text: string) => [...text].map(char => char.charCodeAt(0));

test('reads the size from PNG, GIF, JPEG and WebP headers', () => {
  const png = [0x89, ...ascii('PNG'), 13, 10, 26, 10, ...be32(13), ...ascii('IHDR'), ...be32(1200), ...be32(800), 8, 6, 0, 0, 0];
  assert.deepEqual(imageSizeFromDataUrl(dataUrl('image/png', png)), { width: 1200, height: 800 });

  const gif = [...ascii('GIF89a'), ...le16(320), ...le16(480), 0, 0, 0];
  assert.deepEqual(imageSizeFromDataUrl(dataUrl('image/gif', gif)), { width: 320, height: 480 });

  const app0 = [0xff, 0xe0, ...be16(16), ...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof0 = [0xff, 0xc0, ...be16(17), 8, ...be16(1080), ...be16(1920), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const jpeg = [0xff, 0xd8, ...app0, 0xff, 0xdb, ...be16(4), 0, 0, ...sof0, 0xff, 0xd9];
  assert.deepEqual(imageSizeFromDataUrl(dataUrl('image/jpeg', jpeg)), { width: 1920, height: 1080 });

  const vp8x = [...ascii('RIFF'), ...le24(100), 0, ...ascii('WEBP'), ...ascii('VP8X'), 10, 0, 0, 0, 0, 0, 0, 0, ...le24(799), ...le24(1599), 0, 0];
  assert.deepEqual(imageSizeFromDataUrl(dataUrl('image/webp', vp8x)), { width: 800, height: 1600 });
});

test('unknown or broken data URLs have no size', () => {
  assert.equal(imageSizeFromDataUrl(undefined), null);
  assert.equal(imageSizeFromDataUrl('https://example.com/a.png'), null);
  assert.equal(imageSizeFromDataUrl('data:image/png;base64,AAAA'), null);
  assert.equal(imageSizeFromDataUrl(dataUrl('image/jpeg', [0xff, 0xd8, 0xff, 0xe0, 0, 2])), null);
});

test('thumbnails keep the picture shape, clamped between 0.6 and 1.8', () => {
  assert.equal(noteThumbAspect(null), NOTE_THUMB_FALLBACK_ASPECT);
  assert.equal(noteThumbAspect({ width: 300, height: 1000 }), 0.6);
  assert.equal(noteThumbAspect({ width: 4000, height: 1000 }), 1.8);
  assert.deepEqual(noteThumbSize({ width: 1000, height: 1000 }, 500), { width: NOTE_THUMB_HEIGHT, height: NOTE_THUMB_HEIGHT });
  assert.deepEqual(noteThumbSize({ width: 1600, height: 900 }, 500), { width: 356, height: 200 });
  assert.deepEqual(noteThumbSize({ width: 1600, height: 900 }, 280), { width: 280, height: 158 }, 'narrow bubbles shrink both sides');
});

test('the viewer opens on the tapped note even when two notes carry the same picture', () => {
  const same = 'data:image/png;base64,AAAA';
  const gallery = noteImageGallery([
    { id: 'a', imageDataUrl: same },
    { id: 'b' },
    { id: 'c', imageDataUrl: 'data:image/png;base64,BBBB' },
    { id: 'd', imageDataUrl: same },
  ]);
  assert.deepEqual(gallery.urls, [same, 'data:image/png;base64,BBBB', same]);
  assert.equal(gallery.indexOf('a'), 0);
  assert.equal(gallery.indexOf('d'), 2);
  assert.equal(gallery.indexOf('b'), -1);
});

test('the list follows new notes only when it is already at the end', () => {
  assert.equal(isNearEnd(600, 400, 1000), true);
  assert.equal(isNearEnd(570, 400, 1000), true);
  assert.equal(isNearEnd(500, 400, 1000), false);
  assert.equal(isNearEnd(0, 400, 300), true, 'short lists are always at the end');
});
