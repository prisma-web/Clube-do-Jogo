import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { themeFontFamilies, themeTokenDefaults } from '../../packages/domain/src/theme-tokens';
import type { ThemeFontKey } from '../../packages/domain/src/theme-tokens';
import { themes } from '../../packages/domain/src/themes';
import { renderShapes, renderUniwindCss, renderWebCss } from '../../scripts/themes/generate.mjs';
import { parsePaint, resolveValue, resolvedColor } from '../../scripts/themes/tokens.mjs';

const fontsDir = new URL('../../apps/mobile-next/assets/fonts/', import.meta.url);

test('o app recebe o arquivo e a licença de cada peso de cada família', () => {
  for (const [key, font] of Object.entries(themeFontFamilies) as [ThemeFontKey, (typeof themeFontFamilies)[ThemeFontKey]][]) {
    for (const weight of font.weights) assert.ok(existsSync(new URL(`${font.files}-${weight}.ttf`, fontsDir)), `${key} ${weight}`);
    const licence = font.files === 'Domitian' ? 'LICENSE-Domitian.txt' : `OFL-${font.files}.txt`;
    assert.match(readFileSync(new URL(licence, fontsDir), 'utf8'), /SIL Open Font License/i, key);
  }
});

test('as misturas de cor dão o mesmo resultado que o navegador', () => {
  const map = new Map([
    ['label', '#f5f5f7'],
    ['accent', '#c9a24a'],
    ['bg-2', '#181911'],
    ['orange', 'light-dark(#ff9500, #ff9f0a)'],
  ]);
  assert.equal(resolveValue('color-mix(in srgb, var(--label) 70%, transparent)', map, 'dark'), '#f5f5f7b3');
  assert.equal(resolveValue('color-mix(in srgb, var(--accent) 26%, var(--bg-2))', map, 'dark'), '#463d20');
  assert.equal(resolveValue('var(--orange)', map, 'light'), '#ff9500');
  assert.equal(resolveValue('0 1px var(--orange)', map, 'dark'), '0 1px #ff9f0a');
  assert.equal(resolveValue('var(--missing, 2px)', map, 'dark'), '2px');
});

test('cores derivadas seguem a regra única e respeitam o que o tema sobrescreve', () => {
  assert.equal(resolvedColor('original', 'label-2'), '#f5f5f7b3');
  assert.equal(resolvedColor('retro-tech', 'label-2'), '#332d2ae0');
  assert.equal(resolvedColor('peaceful-island', 'label-2'), '#5f4b37');
  assert.equal(resolvedColor('retro-tech', 'pink'), '#c2183a');
  assert.equal(resolvedColor('peaceful-island', 'red'), '#ff3b30');
  assert.equal(resolvedColor('deluxe', 'red'), '#ff453a');
  assert.equal(resolvedColor('original', 'glass-bg'), '#222229');
  assert.equal(resolvedColor('original', 'glass-bg', { touch: false }), '#222229bd');
});

test('no app, cada tema declara exatamente as mesmas variáveis, como o Uniwind exige', () => {
  const css = renderUniwindCss();
  const variants = [...css.matchAll(/@variant ([\w-]+) \{([^}]*)\}/g)].map(([, name, body]) => ({
    name,
    variables: [...body.matchAll(/(--[\w-]+):/g)].map(([, variable]) => variable).join(','),
  }));
  assert.deepEqual(variants.map(variant => variant.name), ['light', 'dark', ...themes.map(theme => theme.id)]);
  assert.equal(new Set(variants.map(variant => variant.variables)).size, 1);
  assert.doesNotMatch(css, /color-mix|light-dark|var\(/);
  const body = (name: string) => new RegExp(`@variant ${name} \\{([^}]*)\\}`).exec(css)?.[1];
  assert.equal(body('light'), body('retro-tech'));
  assert.equal(body('dark'), body('original'));
});

test('no app, o gradiente do botão vai sem camadas que o Uniwind descarta', () => {
  const css = renderUniwindCss();
  const value = (theme: string, variable: string) => new RegExp(`@variant ${theme} \\{[^}]*${variable}: ([^;]+);`).exec(css)?.[1];
  assert.equal(value('deluxe', '--button-fill'), 'linear-gradient(180deg, #f3dc94, #d9b254 42%, #bb8a31)');
  assert.equal(value('peaceful-island', '--button-fill'), 'none');
  assert.equal(value('luminous-grove', '--button-fill'), 'none');
  assert.equal(value('luminous-grove', '--color-button-fill'), '#62d0f7');
  assert.equal(value('deluxe', '--color-surface-card'), '#181911');
});

test('gradientes viram dados que o app desenha com SVG', () => {
  assert.deepEqual(parsePaint('radial-gradient(ellipse 72% 130% at 50% 36%, #c2f2ff, #62d0f7 46%, #2b9fe2) #62d0f7'), {
    color: '#62d0f7',
    layers: [
      {
        type: 'radial',
        repeating: false,
        shape: 'ellipse',
        size: ['72%', '130%'],
        at: ['50%', '36%'],
        stops: [
          { color: '#c2f2ff', positions: [] },
          { color: '#62d0f7', positions: ['46%'] },
          { color: '#2b9fe2', positions: [] },
        ],
        placement: null,
      },
    ],
  });
  const card = parsePaint('linear-gradient(0deg, rgb(255 138 54 / 17%), transparent) 0 100% / 100% 72px no-repeat, rgb(25 24 27 / 86%)');
  assert.equal(card.color, '#19181bdb');
  assert.deepEqual(card.layers[0].placement, { position: ['0', '100%'], size: ['100%', '72px'], repeat: 'no-repeat' });
  assert.match(renderShapes(), /"luminous-grove": \{[\s\S]*?"paints": \{[\s\S]*?"tab-indicator": \{\s*"color": null,\s*"layers": \[\s*\{\s*"type": "radial"/);
});

test('na web, só o tema que muda um componente recebe a regra desse componente', () => {
  const css = renderWebCss();
  assert.match(css, /:root\[data-theme='deluxe'\] \.list-title \{[^}]*font-variant: var\(--list-title-variant\)/);
  assert.doesNotMatch(css, /:root\[data-theme='original'\] \.list-title/);
  assert.match(css, /\.theme-shell\[data-section='buscar'\] \{\s*--section: #a9d97a;\s*--section-deep: #2c5f1f;/);
  assert.match(css, /:root\[data-theme='peaceful-island'\] \.theme-shell \{[^}]*--tab-indicator: var\(--section\)/);
});

test('o app recebe cores resolvidas por seção da Ilha Pacífica e formas por tema', async () => {
  const shapes = renderShapes();
  assert.match(shapes, /"buscar": \{\s*"section": "#a9d97a",\s*"section-deep": "#2c5f1f",\s*"list-title-color": "#2c5f1f"/);
  assert.equal(themeTokenDefaults.radii['r-button'], '999px');
  assert.match(shapes, /"retro-tech": \{[\s\S]*?"radii": \{\s*"control": 2,/);
});
