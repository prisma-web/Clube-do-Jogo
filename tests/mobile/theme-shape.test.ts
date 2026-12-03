import assert from 'node:assert/strict';
import { test } from 'node:test';
import normalizeColor from '@react-native/normalize-colors';
import { themes, themeShapes } from '@clube-do-jogo/domain';
import { applyThemeShape, controlTextStyle, titleTextStyle } from '../../apps/mobile/src/theme/shape';
import { decorAccentPanel, decorInk, decorOutline, decorPanel, decorSquare } from '../../apps/mobile/src/theme/decor';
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
  for (const theme of themes.filter(item => !themeShapes[item.id].decor)) {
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

test('toda cor e sombra das decorações é entendida pelo React Native', () => {
  for (const theme of themes) {
    const decor = themeShapes[theme.id].decor;
    if (!decor) continue;
    const colors = [decor.ink, decor.onInk, decor.panel, decor.panelDeep, decor.ownedPanel, decor.line, decor.medalEdge, ...decor.medals];
    if (decor.rim) colors.push(decor.rim.color);
    for (const color of colors) assert.notEqual(normalizeColor(color), null, `${theme.id} ${color}`);
    for (const shadow of Object.values(decor.shadows)) {
      const color = shadow.slice(shadow.indexOf('rgba'));
      assert.notEqual(normalizeColor(color), null, `${theme.id} ${shadow}`);
    }
  }
});

const island = themeShapes['peaceful-island'];
const islandColors = themePalettes['peaceful-island'];
const islandDecor = island.decor;
assert.ok(islandDecor);

test('Ilha Pacífica transforma cartão de superfície em bolha de papel com aro branco e sombra em degrau', () => {
  const shaped = applyThemeShape({ ...sheet, card: { ...sheet.card, backgroundColor: islandColors.surfaceSofter } }, island, islandColors);
  assert.deepEqual(shaped.card, {
    borderRadius: 28,
    borderWidth: 3,
    borderColor: '#ffffff',
    backgroundColor: islandDecor.panel,
    boxShadow: islandDecor.shadows.card,
  });
});

test('Ilha Pacífica arredonda cantos grandes, preserva os pequenos e não troca a fonte', () => {
  const shaped = applyThemeShape(
    { ...sheet, input: { borderRadius: radii.xxl, backgroundColor: '#123456' }, chip: { borderRadius: radii.md } },
    island,
    islandColors,
  );
  assert.equal(shaped.input.borderRadius, 28);
  assert.equal(shaped.chip.borderRadius, radii.md);
  assert.equal(shaped.pill.borderRadius, radii.full);
  assert.equal(shaped.avatar.borderRadius, 20);
  assert.equal('fontFamily' in shaped.title, false);
});

test('decoração da Ilha mantém os cantos arredondados e a do Retro Tech os deixa retos', () => {
  assert.deepEqual(decorSquare(islandDecor), {});
  assert.deepEqual(decorSquare(retro.decor), { borderRadius: 0 });
  assert.deepEqual(decorSquare(null), {});
  assert.equal('borderRadius' in decorInk(islandDecor, 'control'), false);
  assert.equal(decorInk(retro.decor).borderRadius, 0);
});

test('botão secundário da Ilha tem contorno tracejado de madeira; o do Retro Tech, linha contínua', () => {
  assert.deepEqual(decorOutline(islandDecor), { borderWidth: 2, borderStyle: 'dashed', borderColor: islandDecor.line, backgroundColor: 'transparent' });
  assert.deepEqual(decorOutline(retro.decor), { borderRadius: 0, borderWidth: 1, borderColor: retro.decor?.line, backgroundColor: 'transparent' });
});

test('só o Retro Tech, de cantos retos, tem lombada no painel; a Ilha mantém o aro inteiro', () => {
  assert.deepEqual(decorAccentPanel(islandDecor), decorPanel(islandDecor));
  assert.equal(decorAccentPanel(retro.decor).borderLeftWidth, 4);
  assert.equal(decorAccentPanel(retro.decor, 'dialog').borderLeftWidth, 5);
});
