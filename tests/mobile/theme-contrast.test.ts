import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTRAST_BODY_TEXT, CONTRAST_LARGE_TEXT, contrastRatio, themes, themeShapes } from '@clube-do-jogo/domain';
import { themePalettes, type ThemeColors } from '../../apps/mobile/src/theme/palette';

type Token = keyof ThemeColors;

const surfaces: readonly Token[] = ['background', 'surface', 'card', 'surfaceSoft', 'surfaceSofter', 'surfaceDeep'];
const bodyText: readonly Token[] = ['foreground', 'zinc300', 'zinc400', 'zinc500', 'violet300', 'amber300', 'emerald300', 'red300'];
const largeTextAndIcons: readonly Token[] = ['zinc600', 'violet400', 'amber400', 'emerald400', 'sky400', 'red400', 'pink400'];
const filledControls: readonly [Token, Token][] = [
  ['primaryOn', 'violet500'],
  ['primaryOn', 'violet600'],
  ['amber950', 'amber400'],
];

function failures(colors: ThemeColors, texts: readonly Token[], minimum: number): string[] {
  const found: string[] = [];
  for (const text of texts) {
    for (const surface of surfaces) {
      const ratio = contrastRatio(colors[text], colors[surface], colors.background);
      if (ratio < minimum) found.push(`${text} sobre ${surface}: ${ratio.toFixed(2)}`);
    }
  }
  return found;
}

for (const theme of themes) {
  const colors = themePalettes[theme.id];

  test(`${theme.name}: texto do corpo tem contraste 4,5:1 em toda superfície`, () => {
    assert.deepEqual(failures(colors, bodyText, CONTRAST_BODY_TEXT), []);
  });

  test(`${theme.name}: texto grande e ícones têm contraste 3:1 em toda superfície`, () => {
    assert.deepEqual(failures(colors, largeTextAndIcons, CONTRAST_LARGE_TEXT), []);
  });

  test(`${theme.name}: texto sobre botões e selos cheios tem contraste 4,5:1`, () => {
    const found = filledControls
      .map(([text, fill]) => [text, fill, contrastRatio(colors[text], colors[fill])] as const)
      .filter(([, , ratio]) => ratio < CONTRAST_BODY_TEXT)
      .map(([text, fill, ratio]) => `${text} sobre ${fill}: ${ratio.toFixed(2)}`);
    assert.deepEqual(found, []);
  });

  const decor = themeShapes[theme.id].decor;
  if (decor) {
    test(`${theme.name}: texto sobre os painéis e a tinta da decoração tem contraste 4,5:1`, () => {
      const pairs: [string, string, string][] = [
        ['onInk', decor.onInk, decor.ink],
        ['foreground/panel', colors.foreground, decor.panel],
        ['foreground/panelDeep', colors.foreground, decor.panelDeep],
        ['foreground/ownedPanel', colors.foreground, decor.ownedPanel],
        ['zinc500/panel', colors.zinc500, decor.panel],
        ['zinc500/panelDeep', colors.zinc500, decor.panelDeep],
        ...decor.medals.map((medal, index): [string, string, string] => [`onInk/medal${index}`, decor.onInk, medal]),
      ];
      const found = pairs
        .map(([name, text, back]) => [name, contrastRatio(text, back)] as const)
        .filter(([, ratio]) => ratio < CONTRAST_BODY_TEXT)
        .map(([name, ratio]) => `${name}: ${ratio.toFixed(2)}`);
      assert.deepEqual(found, []);
    });
  }
}

test('Ilha Pacífica no app usa a paleta da web: papel, tinta de madeira e teal profundo', () => {
  const island = themePalettes['peaceful-island'];
  assert.equal(island.surface, '#fff8e7');
  assert.equal(island.surfaceDeep, '#f5e9c8');
  assert.equal(island.foreground, '#4a3726');
  assert.equal(island.zinc400, '#6b5640');
  assert.equal(island.violet400, '#17766c');
  assert.equal(themeShapes['peaceful-island'].decor?.ink, '#f7d154');
});

test('Bosque Luminoso pinta as ações principais com a luz dourada do espírito', () => {
  assert.equal(themePalettes['luminous-grove'].violet500, '#ffd98a');
  assert.ok(contrastRatio(themePalettes['luminous-grove'].primaryOn, '#ffd98a') >= 7);
});
