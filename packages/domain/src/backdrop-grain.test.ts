import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { BACKDROP_GRAIN, backdropGrainUri, fractalNoise, grayAlphaPng, toBase64 } from './backdrop-grain';

test('fractal noise stays between 0 and 1 around a middle grey, and repeats the same way every time', () => {
  const noise = fractalNoise(32, BACKDROP_GRAIN.frequency, BACKDROP_GRAIN.octaves);
  const mean = noise.reduce((sum, value) => sum + value, 0) / noise.length;
  assert.ok(noise.every((value) => value >= 0 && value <= 1));
  assert.ok(Math.abs(mean - 0.5) < 0.1, `mean ${mean}`);
  assert.ok(Math.max(...noise) - Math.min(...noise) > 0.3);
  assert.deepEqual(fractalNoise(32, BACKDROP_GRAIN.frequency, BACKDROP_GRAIN.octaves), noise);
});

test('stitched noise tiles without a seam: the last column leads into the first like any other neighbour', () => {
  const size = 40;
  const noise = fractalNoise(size, BACKDROP_GRAIN.frequency, BACKDROP_GRAIN.octaves);
  let seam = 0;
  let inside = 0;
  for (let y = 0; y < size; y++) {
    seam += Math.abs(noise[y * size + size - 1] - noise[y * size]);
    for (let x = 1; x < size; x++) inside += Math.abs(noise[y * size + x] - noise[y * size + x - 1]);
  }
  assert.ok(seam / size < (2 * inside) / (size * (size - 1)), `${seam / size} vs ${inside / (size * (size - 1))}`);
});

test('the grain tile is a valid grey-and-alpha PNG of its size', () => {
  const png = grayAlphaPng(3, 2, 188, [0, 50, 100, 150, 200, 255]);
  assert.deepEqual([...png.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(png.buffer);
  assert.equal(view.getUint32(16), 3);
  assert.equal(view.getUint32(20), 2);
  const idat = png.indexOf(0x49, 33);
  const length = view.getUint32(idat - 4);
  const raw = inflateSync(png.slice(idat + 4, idat + 4 + length));
  assert.deepEqual([...raw], [0, 188, 0, 188, 50, 188, 100, 0, 188, 150, 188, 200, 188, 255]);
});

test('base64 matches the standard encoding, padding included', () => {
  for (const text of ['', 'a', 'ab', 'abc', 'abcd', 'grain…']) {
    const bytes = new TextEncoder().encode(text);
    assert.equal(toBase64(bytes), Buffer.from(bytes).toString('base64'));
  }
});

test('the grain is a data URI built once', () => {
  const uri = backdropGrainUri();
  assert.ok(uri.startsWith('data:image/png;base64,iVBORw0KGgo'));
  assert.equal(backdropGrainUri(), uri);
});
