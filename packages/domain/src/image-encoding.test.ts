import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  imageHasMetadata,
  mediaImageDataUrlLength,
  NOTE_IMAGE_ENCODINGS,
  noteImageLabels,
  noteImageProblem,
  noteImageType,
  reencodedSourceType,
  scaledImageSize,
  smallestEncoding,
} from './image-encoding';
import { AVATAR_IMAGE, CLUB_PICTURE_IMAGE, probeImage } from './media-image';

const fixture = (name: string) => new Uint8Array(readFileSync(resolve(import.meta.dirname, '../assets/image-metadata', name)));

test('a picture rule becomes the data URL length its bytes fit in', () => {
  assert.equal(mediaImageDataUrlLength(CLUB_PICTURE_IMAGE), 580_000);
  assert.equal(mediaImageDataUrlLength(AVATAR_IMAGE), 266_664);
});

test('an image is scaled down to fit its longest side and never up', () => {
  assert.deepEqual(scaledImageSize({ width: 4032, height: 3024 }, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(scaledImageSize({ width: 3000, height: 4000 }, 1280), { width: 960, height: 1280 });
  assert.deepEqual(scaledImageSize({ width: 300, height: 200 }, 512), { width: 300, height: 200 });
  assert.deepEqual(scaledImageSize({ width: 5000, height: 2 }, 512), { width: 512, height: 1 });
});

test('encoding tries each setting in order and stops at the first result under the limit', async () => {
  const tried: Array<readonly [number, number]> = [];
  const lengths = [40, 30, 9, 5, 2];
  const result = await smallestEncoding(NOTE_IMAGE_ENCODINGS, 10, async (side, quality) => 'x'.repeat(lengths[tried.push([side, quality]) - 1]));
  assert.equal(result, 'x'.repeat(9));
  assert.deepEqual(tried, [
    [1600, 0.82],
    [1600, 0.7],
    [1280, 0.7],
  ]);
});

test('encoding keeps the smallest result it produced', async () => {
  const sizes = [30, 50, 20, 40, 25];
  let index = 0;
  assert.equal(await smallestEncoding(NOTE_IMAGE_ENCODINGS, 5, async () => 'x'.repeat(sizes[index++])), 'x'.repeat(20));
  assert.equal(await smallestEncoding(NOTE_IMAGE_ENCODINGS, 5, async () => null), null);
});

test('note images follow the web composer rules', () => {
  assert.equal(noteImageProblem({ type: 'image/heic', size: 10 }), noteImageLabels.wrongType);
  assert.equal(noteImageProblem({ type: 'image/gif', size: 1_000_001 }), 'Escolha um GIF de até 1 MB.');
  assert.equal(noteImageProblem({ type: 'image/gif', size: 1_000_000 }), null);
  assert.equal(noteImageProblem({ type: 'image/jpg', size: 25_000_001 }), 'Escolha uma imagem de até 25 MB.');
  assert.equal(noteImageProblem({ type: 'image/png', size: null }), null);
  assert.equal(noteImageType(' IMAGE/GIF '), 'image/gif');
  assert.equal(noteImageType('image/jpg'), 'image/jpeg');
});

test('the app re-encodes HEIC photos, so it accepts them as sources and the web does not', () => {
  assert.equal(noteImageProblem({ type: 'image/heic', size: 3_000_000 }, { reencoded: true }), null);
  assert.equal(noteImageProblem({ type: 'IMAGE/HEIF', size: 3_000_000 }, { reencoded: true }), null);
  assert.equal(noteImageProblem({ type: 'image/heic', size: 26_000_000 }, { reencoded: true }), noteImageLabels.sourceTooLarge);
  assert.equal(noteImageProblem({ type: 'image/tiff', size: 10 }, { reencoded: true }), noteImageLabels.wrongType);
  assert.equal(reencodedSourceType('image/heic'), 'image/heic');
  assert.equal(reencodedSourceType('image/jpg'), 'image/jpeg');
  assert.equal(reencodedSourceType('image/gif'), null);
  assert.equal(reencodedSourceType(undefined), null);
});

test('location metadata, as EXIF or XMP, is found in every format the app stores', () => {
  for (const format of ['jpg', 'webp', 'png']) {
    assert.equal(imageHasMetadata(fixture(`gps.${format}`)), true, `gps.${format}`);
    assert.equal(imageHasMetadata(fixture(`xmp.${format}`)), true, `xmp.${format}`);
    assert.equal(imageHasMetadata(fixture(`clean.${format}`)), false, `clean.${format}`);
    assert.deepEqual(probeImage(fixture(`clean.${format}`)), { type: probeImage(fixture(`gps.${format}`))?.type, width: 24, height: 16 });
  }
});
