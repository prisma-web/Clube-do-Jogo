import assert from 'node:assert/strict';
import { test } from 'node:test';
import { themeShapes } from './theme-shapes';
import { themes } from './themes';

const shapedThemes: readonly string[] = ['retro-tech', 'peaceful-island'];

test('só o Retro Tech e a Ilha Pacífica mudam a forma do app', () => {
  for (const theme of themes.filter(item => !shapedThemes.includes(item.id))) {
    assert.deepEqual(themeShapes[theme.id], { font: 'sans', corners: null, button: null, tab: null, title: null, decor: null }, theme.id);
  }
});

test('Retro Tech no app: fonte mono, cantos de 12px para cima em 2px, botões e abas espaçados', () => {
  const shape = themeShapes['retro-tech'];
  assert.equal(shape.font, 'mono');
  assert.deepEqual(shape.corners, { from: 12, radius: 2 });
  assert.deepEqual(shape.button, { letterSpacingEm: 0.045 });
  assert.deepEqual(shape.tab, { fontSize: 10, letterSpacingEm: 0.012 });
  assert.equal(shape.decor?.ink, '#4b413d');
});

test('Ilha Pacífica no app: bolha arredondada, aro branco, sombra em degrau e contorno tracejado', () => {
  const shape = themeShapes['peaceful-island'];
  assert.deepEqual(shape.corners, { from: 20, radius: 28 });
  assert.equal(shape.decor?.square, false);
  assert.deepEqual(shape.decor?.rim, { width: 3, color: '#ffffff' });
  assert.deepEqual(shape.decor?.outline, { width: 2, style: 'dashed' });
  assert.match(shape.decor?.shadows.card ?? '', /^0px 4px 0px rgba\(/);
  assert.equal(shape.decor?.panel, '#fff8e7');
});
