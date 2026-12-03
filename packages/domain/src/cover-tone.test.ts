import assert from 'node:assert/strict';
import test from 'node:test';
import { coverTone } from './cover-tone';

function pixels(...colors: Array<[number, number, number, number?]>) {
  return colors.flatMap(([r, g, b, a = 255]) => [r, g, b, a]);
}

test('a mostly purple cover with a dark background reads as purple', () => {
  const sample = pixels(
    ...Array.from({ length: 30 }, () => [10, 8, 14] as [number, number, number]),
    ...Array.from({ length: 10 }, () => [120, 40, 200] as [number, number, number]),
  );
  const tone = coverTone(sample)!;
  assert.ok(tone.hue > 260 && tone.hue < 285, `hue ${tone.hue}`);
  assert.ok(tone.luminance < 0.15);
});

test('a yellow cover reads as yellow and bright', () => {
  const tone = coverTone(pixels(...Array.from({ length: 20 }, () => [240, 200, 40] as [number, number, number])))!;
  assert.ok(tone.hue > 40 && tone.hue < 55, `hue ${tone.hue}`);
  assert.ok(tone.luminance > 0.7);
  assert.ok(tone.colorfulness > 0.7);
});

test('reds on both sides of 0° average to red, not to cyan', () => {
  const tone = coverTone(pixels([230, 20, 40], [230, 40, 20], [230, 20, 40], [230, 40, 20]))!;
  assert.ok(tone.hue < 10 || tone.hue > 350, `hue ${tone.hue}`);
});

test('a gray cover has no colorfulness, and transparent or empty samples are ignored', () => {
  const tone = coverTone(pixels([128, 128, 128], [60, 60, 60], [0, 0, 0, 0]))!;
  assert.equal(tone.colorfulness, 0);
  assert.equal(coverTone([]), null);
  assert.equal(coverTone(pixels([255, 0, 0, 0])), null);
});
