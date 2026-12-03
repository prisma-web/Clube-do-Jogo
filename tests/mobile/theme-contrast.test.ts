import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ViewStyle } from 'react-native';
import { CONTRAST_BODY_TEXT, CONTRAST_LARGE_TEXT, compositeOver, contrastRatio, parseColor, themes, themeShapes, type Rgba } from '@clube-do-jogo/domain';
import { backdropScrim } from '../../apps/mobile/src/theme/backdrop';
import { badgeInk, badgeTones } from '../../apps/mobile/src/theme/badges';
import { themeFinishes } from '../../apps/mobile/src/theme/finish';
import { themePalettes, type ThemeColors } from '../../apps/mobile/src/theme/palette';

type Token = keyof ThemeColors;

const bases: readonly Token[] = ['background', 'surface', 'card'];
const layers: readonly Token[] = ['surfaceSoft', 'surfaceSofter', 'surfaceDeep'];
const scenicThemes = new Set(['peaceful-island', 'luminous-grove', 'cosmic-campfire']);
const bodyText: readonly Token[] = ['foreground', 'zinc300', 'zinc400', 'zinc500', 'violet300', 'amber300', 'emerald300', 'sky400', 'red300'];
const largeTextAndIcons: readonly Token[] = ['zinc600', 'violet400', 'amber400', 'emerald400', 'red400', 'pink400'];
const filledControls: readonly [Token, Token][] = [
  ['primaryOn', 'violet500'],
  ['primaryOn', 'violet600'],
  ['amber950', 'amber400'],
];

function color(value: string): Rgba {
  const parsed = parseColor(value);
  assert.ok(parsed, value);
  return parsed;
}

function css({ r, g, b }: Rgba): string {
  return `rgb(${r}, ${g}, ${b})`;
}

function composed(colors: ThemeColors, stack: readonly Token[]): string {
  return css(stack.reduce((back, token) => compositeOver(color(colors[token]), back), color(colors.background)));
}

function gradientColors({ experimental_backgroundImage: image }: ViewStyle): string[] {
  assert.equal(typeof image, 'string');
  return String(image).match(/#[0-9a-f]{3,8}|rgba?\([^)]*\)/g) ?? [];
}

const surfaceStacks: readonly (readonly Token[])[] = [
  ['zinc900'],
  ...bases.flatMap(base => [
    [base],
    ...layers.flatMap(layer => [[base, layer], ...layers.map(inner => [base, layer, inner])]),
  ]),
];

function failures(colors: ThemeColors, texts: readonly Token[], minimum: number): string[] {
  const found: string[] = [];
  for (const stack of surfaceStacks) {
    const surface = composed(colors, stack);
    for (const text of texts) {
      const ratio = contrastRatio(colors[text], surface);
      if (ratio < minimum) found.push(`${text} sobre ${stack.join(' > ')}: ${ratio.toFixed(2)}`);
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

  test(`${theme.name}: cartões e balões se destacam do fundo onde estão`, () => {
    const page = composed(colors, []);
    const card = composed(colors, ['surfaceSofter']);
    assert.ok(contrastRatio(card, page) >= 1.1, `cartão sobre a página: ${contrastRatio(card, page).toFixed(2)}`);
    for (const back of [page, card]) {
      const ratio = contrastRatio(colors.bubble, back);
      assert.ok(ratio >= 1.1, `balão sobre ${back}: ${ratio.toFixed(2)}`);
    }
  });

  test(`${theme.name}: texto do balão e da opção escolhida tem contraste 4,5:1`, () => {
    const texts: readonly Token[] = ['foreground', 'zinc300', 'zinc400', 'violet300', 'amber300', 'red300'];
    const found = (['bubble', 'selected'] as const).flatMap(back => texts
      .filter(text => contrastRatio(colors[text], colors[back]) < CONTRAST_BODY_TEXT)
      .map(text => `${text} sobre ${back}`));
    assert.deepEqual(found, []);
  });

  test(`${theme.name}: texto sobre botões e selos cheios tem contraste 4,5:1`, () => {
    const found = filledControls
      .map(([text, fill]) => [text, fill, contrastRatio(colors[text], colors[fill])] as const)
      .filter(([, , ratio]) => ratio < CONTRAST_BODY_TEXT)
      .map(([text, fill, ratio]) => `${text} sobre ${fill}: ${ratio.toFixed(2)}`);
    assert.deepEqual(found, []);
  });

  if (scenicThemes.has(theme.id)) {
    test(`${theme.name}: texto direto sobre o cenário continua legível no pior pixel da cena`, () => {
      const worstPixel = color(theme.scheme === 'dark' ? '#ffffff' : '#000000');
      for (const stop of backdropScrim) {
        const back = css(compositeOver(color(`${colors.background}${stop.alpha}`), worstPixel));
        const text = stop.at === '0%' ? colors.foreground : colors.zinc400;
        const ratio = contrastRatio(text, back);
        assert.ok(ratio >= CONTRAST_BODY_TEXT, `${stop.at}: ${ratio.toFixed(2)}`);
      }
    });
  }

  const { medals, primary, card } = themeFinishes[theme.id];

  test(`${theme.name}: número da colocação tem contraste 4,5:1 sobre a medalha`, () => {
    for (const face of [...medals.places, medals.rest]) {
      const ratio = contrastRatio(face.ink, face.color);
      assert.ok(ratio >= CONTRAST_BODY_TEXT, `${face.ink} sobre ${face.color}: ${ratio.toFixed(2)}`);
    }
  });

  if (primary) {
    test(`${theme.name}: texto do botão principal tem contraste 4,5:1 em todo o gradiente`, () => {
      for (const fill of gradientColors(primary)) {
        const back = css(compositeOver(color(fill), color(colors.violet600)));
        const ratio = contrastRatio(colors.primaryOn, back);
        assert.ok(ratio >= CONTRAST_BODY_TEXT, `${fill}: ${ratio.toFixed(2)}`);
      }
    });
  }

  if (card) {
    test(`${theme.name}: texto continua legível no ponto mais claro e no mais escuro do cartão`, () => {
      for (const fill of gradientColors(card)) {
        for (const surface of ['surfaceSofter', 'surfaceSoft', 'card'] as const) {
          const back = css(compositeOver(color(fill), color(composed(colors, [surface]))));
          for (const text of bodyText) {
            const ratio = contrastRatio(colors[text], back);
            assert.ok(ratio >= CONTRAST_BODY_TEXT, `${text} sobre ${surface} com ${fill}: ${ratio.toFixed(2)}`);
          }
        }
      }
    });
  }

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

test('Bosque Luminoso não usa amarelo: ações, destaques e ícones puxam para o azul', () => {
  const grove = themePalettes['luminous-grove'];
  for (const token of ['violet300', 'violet400', 'violet500', 'violet600', 'amber300', 'amber400'] as const) {
    const { r, b } = color(grove[token]);
    assert.ok(b > r, `${token} ${grove[token]}`);
  }
});

test('ícones das medalhas têm contraste 4,5:1 sobre a moeda', () => {
  for (const tone of Object.values(badgeTones)) assert.ok(contrastRatio(badgeInk, tone) >= CONTRAST_BODY_TEXT, tone);
});
