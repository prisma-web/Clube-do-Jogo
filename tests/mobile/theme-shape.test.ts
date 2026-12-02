import assert from 'node:assert/strict';
import { test } from 'node:test';
import normalizeColor from '@react-native/normalize-colors';
import { themes, themeShapes } from '@clube-do-jogo/domain';
import { applyThemeShape, controlTextStyle, titleTextStyle } from '../../apps/mobile/src/theme/shape';
import { themePalettes } from '../../apps/mobile/src/theme/palette';
import { radii } from '../../apps/mobile/src/theme/tokens';

const retro = themeShapes['retro-tech'];
const retroColors = themePalettes['retro-tech'];

const sheet = {
  title: { fontSize: 16, fontWeight: '800' as const },
  row: { flexDirection: 'row' as const },
  card: { borderRadius: radii.xxl, borderWidth: 1, backgroundColor: retroColors.surfaceSofter },
  input: { borderRadius: radii.lg, backgroundColor: retroColors.surfaceSoft },
  chip: { borderRadius: radii.sm },
  pill: { borderRadius: radii.full },
  avatar: { width: 40, height: 40, borderRadius: 20 },
};

test('Retro Tech põe a fonte monoespaçada em todo texto e deixa o resto sem fonte', () => {
  const shaped = applyThemeShape(sheet, retro, retroColors);
  assert.equal(shaped.title.fontFamily, 'Geist Mono');
  assert.equal('fontFamily' in shaped.row, false);
});

test('Retro Tech reduz cantos de 12px para cima a 2px e mantém círculos, pílulas e cantos pequenos', () => {
  const shaped = applyThemeShape(sheet, retro, retroColors);
  assert.equal(shaped.input.borderRadius, 2);
  assert.equal(shaped.chip.borderRadius, radii.sm);
  assert.equal(shaped.pill.borderRadius, radii.full);
  assert.equal(shaped.avatar.borderRadius, 20);
});

test('Retro Tech transforma cartão de superfície em painel reto com sombra sólida', () => {
  const shaped = applyThemeShape(sheet, retro, retroColors);
  assert.deepEqual(shaped.card, {
    borderRadius: 0,
    borderWidth: 0,
    backgroundColor: retro.decor?.panel,
    boxShadow: retro.decor?.shadows.card,
  });
});

test('temas sem forma própria recebem a folha de estilo intacta', () => {
  for (const theme of themes.filter(item => item.id !== 'retro-tech')) {
    assert.equal(applyThemeShape(sheet, themeShapes[theme.id], themePalettes[theme.id]), sheet, theme.id);
  }
});

test('botão do Retro Tech fica em caixa alta com espaçamento proporcional ao tamanho', () => {
  assert.deepEqual(controlTextStyle(retro.button, 12), { fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.54 });
  assert.deepEqual(controlTextStyle(retro.tab, 14), { fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.12 });
  assert.deepEqual(controlTextStyle(themeShapes.original.button, 12), {});
});

test('título de página do Retro Tech usa o tamanho e o espaçamento do h1 da web no celular', () => {
  const title = titleTextStyle(retro.title);
  assert.equal(title.fontSize, 24);
  assert.equal(title.letterSpacing?.toFixed(2), '-0.60');
  for (const theme of themes.filter(item => item.id !== 'retro-tech')) assert.deepEqual(titleTextStyle(themeShapes[theme.id].title), {}, theme.id);
});

test('toda cor e sombra do Retro Tech é entendida pelo React Native', () => {
  const decor = retro.decor;
  assert.ok(decor);
  for (const color of [decor.ink, decor.onInk, decor.panel, decor.panelDeep, decor.ownedPanel, decor.line, decor.medalEdge, ...decor.medals]) {
    assert.notEqual(normalizeColor(color), null, color);
  }
  for (const shadow of Object.values(decor.shadows)) {
    const color = shadow.slice(shadow.indexOf('rgba'));
    assert.notEqual(normalizeColor(color), null, shadow);
  }
});
