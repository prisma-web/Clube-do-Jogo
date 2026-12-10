import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compositeOver, contrastRatio, parseColor } from './contrast';

test('lê hex curto, longo, com alfa e rgba', () => {
  assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor('#4A3726'), { r: 74, g: 55, b: 38, a: 1 });
  assert.deepEqual(parseColor('#ffffff80'), { r: 255, g: 255, b: 255, a: 128 / 255 });
  assert.deepEqual(parseColor('rgba(119, 84, 57, 0.16)'), { r: 119, g: 84, b: 57, a: 0.16 });
  assert.deepEqual(parseColor('rgb(1,2,3)'), { r: 1, g: 2, b: 3, a: 1 });
  assert.equal(parseColor('transparent'), null);
  assert.equal(parseColor('#12345'), null);
});

test('preto sobre branco dá 21:1 e a mesma cor dá 1:1', () => {
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#777777', '#777777'), 1);
  assert.equal(contrastRatio('#ffffff', '#000000'), contrastRatio('#000000', '#ffffff'));
});

test('bate com os valores de referência da WCAG', () => {
  assert.equal(contrastRatio('#767676', '#ffffff').toFixed(2), '4.54');
  assert.equal(contrastRatio('#ffffff', '#1f8a7c').toFixed(2), '4.21');
});

test('compõe fundo translúcido sobre a base antes de medir', () => {
  const solid = compositeOver({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(solid, { r: 127.5, g: 127.5, b: 127.5, a: 1 });
  assert.equal(contrastRatio('#000000', 'rgba(0,0,0,0.5)', '#ffffff'), contrastRatio('#000000', 'rgb(127.5,127.5,127.5)'));
  assert.ok(contrastRatio('#ffffff', 'rgba(255,255,255,0.05)', '#000000') > 15);
});

test('hsl colours parse like the browser does', () => {
  assert.deepEqual(parseColor('hsl(0, 70%, 50%)'), { r: 217, g: 38, b: 38, a: 1 });
  assert.deepEqual(parseColor('hsl(215, 70%, 50%)'), { r: 38, g: 113, b: 217, a: 1 });
  assert.deepEqual(parseColor('hsl(0, 0%, 88%)'), { r: 224, g: 224, b: 224, a: 1 });
  assert.deepEqual(parseColor('hsl(198 50% 9%)'), { r: 11, g: 28, b: 34, a: 1 });
});
