import assert from 'node:assert/strict';
import test from 'node:test';
import { blurhashTone, decodeBlurhash } from './blurhash';

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
const encode83 = (value: number, length: number) =>
  Array.from({ length }, (_, index) => DIGITS[Math.floor(value / 83 ** (length - 1 - index)) % 83]).join('');
const flat = (rgb: number) => `00${encode83(rgb, 4)}`;

test('a hash with only the average colour decodes to that colour everywhere', () => {
  const pixels = decodeBlurhash(flat(0x336699), 3, 2)!;
  assert.equal(pixels.length, 3 * 2 * 4);
  for (let at = 0; at < pixels.length; at += 4) assert.deepEqual([...pixels.slice(at, at + 4)], [0x33, 0x66, 0x99, 255]);
});

test('a broken or truncated hash decodes to nothing', () => {
  assert.equal(decodeBlurhash('', 4, 4), null);
  assert.equal(decodeBlurhash('LEHV6nWB2yk8pyo0adR*.7kCMdn', 4, 4), null);
  assert.equal(decodeBlurhash('00 !!!!', 4, 4), null);
});

test('the reference hash decodes to its picture size with opaque pixels', () => {
  const pixels = decodeBlurhash('LEHV6nWB2yk8pyo0adR*.7kCMdnj', 8, 6)!;
  assert.equal(pixels.length, 8 * 6 * 4);
  for (let at = 3; at < pixels.length; at += 4) assert.equal(pixels[at], 255);
});

test('a cover tone read from a hash follows its brightness', () => {
  assert.ok(blurhashTone(flat(0x101010))!.luminance < 0.1);
  assert.ok(blurhashTone(flat(0xf0f0f0))!.luminance > 0.9);
  assert.equal(blurhashTone(null), null);
  assert.equal(blurhashTone('broken'), null);
});
