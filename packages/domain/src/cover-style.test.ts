import assert from 'node:assert/strict';
import test from 'node:test';
import { backdropLevel } from './backdrop-layout';
import { DEFAULT_BACKDROP_INTENSITY, DEFAULT_BACKDROP_TONE, DEFAULT_FRAMING, backdropFraming, backdropTone, type SavedCover } from './backdrop-tones';
import { coverToSave } from './cover-editor';
import { coverPalette } from './cover-palette';
import {
  COVER_CONTRAST_DEFAULT,
  COVER_LIFT,
  COVER_WHOLE_KEY,
  ORIGINAL_COLORS,
  coverColorMatrix,
  coverContrastFactor,
  coverCssFilter,
  coverFollowWhole,
  coverGrade,
  coverItemLook,
  coverLevel,
  coverLights,
  coverRestyle,
  coverStyle,
  coverToneOfPixels,
  isCoverColor,
} from './cover-style';
import { coverTone } from './cover-tone';

const NONE: SavedCover = { gameIds: null, tone: null, framing: null, intensity: null, cuts: null };
const game = (id: string) => ({ id, title: id, image_url: `https://img/${id}.jpg` });

function legacyMatrix(depth: number, level: number, tint: readonly number[] | null, intensity: number, dim = 1): number[] {
  const luma = [0.2126, 0.7152, 0.0722];
  const gain = 1.3 * level * depth * dim;
  const offset = 0.5 * (1 - 1.3) * dim;
  const tintLuma = tint ? Math.max(0.04, luma[0] * tint[0] + luma[1] * tint[1] + luma[2] * tint[2]) : 1;
  const rows: number[] = [];
  for (let k = 0; k < 3; k++) {
    const factor = tint ? 1 - intensity + (intensity * tint[k]) / tintLuma : 1;
    const keep = 1 - COVER_LIFT[k];
    rows.push(factor * gain * luma[0] * keep, factor * gain * luma[1] * keep, factor * gain * luma[2] * keep, 0, factor * offset * keep + COVER_LIFT[k]);
  }
  rows.push(0, 0, 0, 1, 0);
  return rows;
}

const close = (actual: readonly number[], expected: readonly number[]) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-9, `${index}: ${value} ≠ ${expected[index]}`));
};

test('covers saved before looks existed read as one whole-cover look', () => {
  const old: SavedCover = { gameIds: ['a', 'b'], tone: 'red', intensity: 20, framing: { a: { x: 0.2, y: 0.4, zoom: 1.5 } }, cuts: [30] };
  assert.deepEqual(coverStyle(old), { whole: { color: 'red', intensity: 20, contrast: COVER_CONTRAST_DEFAULT }, items: {} });
  assert.deepEqual(coverStyle(NONE).whole, { color: DEFAULT_BACKDROP_TONE, intensity: DEFAULT_BACKDROP_INTENSITY, contrast: COVER_CONTRAST_DEFAULT });
  assert.equal(coverStyle({ ...NONE, gameIds: ['a'] }).whole.color, 'accent', 'a cover saved with no colour keeps the app colour');
  assert.deepEqual(coverLights(old.framing), {});
});

test('an old cover renders exactly as before: same filter, same matrix', () => {
  const accent = '#c9a24a';
  for (const [tone, intensity, luminance] of [['red', 20, 0.18], ['navy', 90, 0.5], ['light-gray', 90, null], ['accent', 60, 0.3], ['amber', 0, 0.05]] as const) {
    const look = coverStyle({ ...NONE, gameIds: ['a'], tone, intensity }).whole;
    const grade = coverGrade(look, luminance, accent);
    const level = backdropLevel(luminance === null ? null : { luminance });
    const known = backdropTone(tone);
    assert.equal(coverCssFilter(grade), `grayscale(1) brightness(${(level * known.depth).toFixed(2)}) contrast(1.3)`);
    const tinted = (tone === 'accent' || known.saturation > 0) && intensity > 0;
    assert.equal(grade.tintAmount, tinted ? intensity / 100 : 0);
    close(coverColorMatrix(grade), legacyMatrix(known.depth, level, grade.tintRgb, grade.tintAmount));
    close(coverColorMatrix(grade, 0.55), legacyMatrix(known.depth, level, grade.tintRgb, grade.tintAmount, 0.55));
  }
});

test('original colours keep saturation and never tint', () => {
  const grade = coverGrade({ color: ORIGINAL_COLORS, intensity: 90, contrast: COVER_CONTRAST_DEFAULT }, 0.3, '#ffffff');
  assert.equal(grade.saturation, 1);
  assert.equal(grade.tint, null);
  assert.match(coverCssFilter(grade), /^grayscale\(0\) /);
  const matrix = coverColorMatrix(grade);
  assert.ok(matrix[0] > matrix[1] * 3, 'red keeps its own channel');
  assert.ok(isCoverColor(ORIGINAL_COLORS));
  assert.ok(!isCoverColor('ultraviolet'));
});

test('contrast is a continuous spectrum whose middle is the classic treatment', () => {
  assert.equal(coverContrastFactor(COVER_CONTRAST_DEFAULT), 1.3);
  assert.equal(coverContrastFactor(0), 0.8);
  assert.equal(coverContrastFactor(100), 1.8);
  assert.ok(coverContrastFactor(30) < coverContrastFactor(31));
  assert.equal(coverLevel(0.1, 0), 1, 'softest keeps the cover’s own light');
  assert.equal(coverLevel(0.1, 50), backdropLevel({ luminance: 0.1 }));
  assert.equal(coverLevel(0.1, 100), backdropLevel({ luminance: 0.1 }));
  assert.ok(Math.abs(coverLevel(0.1, 25) - (1 + (backdropLevel({ luminance: 0.1 }) - 1) / 2)) < 1e-9);
});

test('per-item looks override the whole cover and survive a save', () => {
  let style = coverStyle({ ...NONE, gameIds: ['a', 'b'], tone: 'blue', intensity: 40 });
  style = coverRestyle(style, 'item', 'a', { color: ORIGINAL_COLORS });
  style = coverRestyle(style, 'item', 'b', { contrast: 80 });
  assert.deepEqual(coverItemLook(style, 'a'), { color: ORIGINAL_COLORS, intensity: 40, contrast: 50 });
  assert.deepEqual(coverItemLook(style, 'b'), { color: 'blue', intensity: 40, contrast: 80 });
  const saved = coverToSave({ games: [game('a'), game('b')], style, framing: { a: { x: 0.25, y: 0.3, zoom: 1 } }, cuts: null, lights: { a: 0.31234, b: 2 } });
  assert.equal(saved.tone, 'blue');
  assert.equal(saved.intensity, 40);
  assert.deepEqual(saved.framing, { a: { x: 0.25, y: 0.3, zoom: 1, tone: ORIGINAL_COLORS, light: 0.312 }, b: { contrast: 80, light: 1 } });
  const read = { ...NONE, gameIds: saved.gameIds, tone: saved.tone, intensity: saved.intensity, framing: saved.framing };
  assert.deepEqual(coverStyle(read), style);
  assert.deepEqual(coverLights(read.framing), { a: 0.312, b: 1 });
  assert.deepEqual(backdropFraming(read.framing, 'a'), { x: 0.25, y: 0.3, zoom: 1 });
  assert.deepEqual(backdropFraming(read.framing, 'b'), DEFAULT_FRAMING, 'old apps read a look-only entry as the default framing');
});

test('a whole-cover change restyles every item at once', () => {
  let style = coverStyle({ ...NONE, gameIds: ['a', 'b'], tone: 'blue' });
  style = coverRestyle(style, 'item', 'a', { color: 'red', contrast: 10 });
  style = coverRestyle(style, 'whole', null, { color: 'green' });
  assert.deepEqual(style.items, { a: { contrast: 10 } });
  assert.equal(coverItemLook(style, 'a').color, 'green');
  style = coverFollowWhole(style, 'a', ['contrast']);
  assert.deepEqual(style.items, {});
});

test('original colours on the whole cover leave a colour old apps know in the tone column', () => {
  const style = coverRestyle(coverStyle(NONE), 'whole', null, { color: ORIGINAL_COLORS, contrast: 70 });
  const saved = coverToSave({ games: [game('a')], style, framing: {}, cuts: null });
  assert.equal(saved.tone, DEFAULT_BACKDROP_TONE);
  assert.equal(saved.intensity, null);
  assert.deepEqual(saved.framing, { [COVER_WHOLE_KEY]: { tone: ORIGINAL_COLORS, contrast: 70 } });
  assert.deepEqual(backdropTone(saved.tone).key, DEFAULT_BACKDROP_TONE);
  assert.deepEqual(coverStyle({ ...NONE, gameIds: ['a'], tone: saved.tone, framing: saved.framing }).whole, { color: ORIGINAL_COLORS, intensity: DEFAULT_BACKDROP_INTENSITY, contrast: 70 });
});

test('garbage in the saved map is ignored, never thrown', () => {
  const framing = { [COVER_WHOLE_KEY]: { tone: 'nope', contrast: 'loud' }, a: 'x', b: { tone: 'red', intensity: 300, contrast: -4, light: 'dim' } };
  const style = coverStyle({ ...NONE, gameIds: ['a', 'b'], tone: 'blue', framing });
  assert.deepEqual(style, { whole: { color: 'blue', intensity: DEFAULT_BACKDROP_INTENSITY, contrast: 50 }, items: { b: { color: 'red', intensity: 100, contrast: 0 } } });
  assert.deepEqual(coverLights(framing), {});
});

test('the cover palette comes from the profile theme, never the viewer', () => {
  assert.deepEqual(coverPalette(null), { accent: '#f5f5f7', bg: '#0a0a0e', dark: true });
  assert.deepEqual(coverPalette('deluxe'), { accent: '#c9a24a', bg: '#070807', dark: true });
  assert.equal(coverPalette('retro-tech').dark, false);
  const accent = coverGrade({ color: 'accent', intensity: 50, contrast: 50 }, 0.3, coverPalette('deluxe').accent);
  assert.equal(accent.tint, '#c9a24a');
});

test('both apps read a cover’s light the same way, from any pixel size', () => {
  const solid = (width: number, height: number, value: number) => Uint8ClampedArray.from({ length: width * height * 4 }, (_, index) => (index % 4 === 3 ? 255 : value));
  const small = coverToneOfPixels(solid(24, 32, 128), 24, 32);
  const large = coverToneOfPixels(solid(96, 128, 128), 96, 128);
  assert.deepEqual(small, large);
  assert.deepEqual(small, coverTone(solid(24, 32, 128)));
  const half = Uint8ClampedArray.from({ length: 96 * 128 * 4 }, (_, index) => (index % 4 === 3 ? 255 : Math.floor(index / 4) % 96 < 48 ? 0 : 255));
  assert.ok(Math.abs((coverToneOfPixels(half, 96, 128)?.luminance ?? 0) - 0.5) < 0.01);
  assert.equal(coverToneOfPixels(new Uint8ClampedArray(4), 0, 0), null);
});
