import assert from 'node:assert/strict';
import { test } from 'node:test';
import { themeShapes } from './theme-shapes';
import { themes } from './themes';

test('só o Retro Tech muda a forma do app', () => {
  for (const theme of themes.filter(item => item.id !== 'retro-tech')) {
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
