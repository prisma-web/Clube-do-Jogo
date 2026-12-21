import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CONTRAST_BODY_TEXT, contrastRatio } from '../../packages/domain/src/contrast';

const css = readFileSync(new URL('../../apps/web/src/styles/desktop-game.css', import.meta.url), 'utf8');
const WHITE_SCENE = '#ffffff';
const PAGE_X = 40;

function block(media: string) {
  const start = css.indexOf(`@media ${media} {`);
  assert.ok(start >= 0, media);
  let depth = 0;
  for (let index = css.indexOf('{', start); index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    if (css[index] === '}' && --depth === 0) return css.slice(start, index);
  }
  throw new Error(`unclosed ${media}`);
}

function rule(source: string, selector: string) {
  const start = source.indexOf(`${selector} {`);
  assert.ok(start >= 0, selector);
  return source.slice(start, source.indexOf('}', start));
}

const px = (source: string, property: string) => Number(new RegExp(`${property}:\\s*(?:minmax\\(0, 1fr\\) )?(\\d+)px`).exec(source)?.[1]);
function veilStops(source: string) {
  const value = /background:\s*linear-gradient\(([\s\S]*)\);/.exec(rule(source, '.game-scene-veil'))![1];
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of value) {
    if (char === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    current += char;
  }
  parts.push(current.trim());
  return parts.flatMap((part) => {
    const stop = /^rgb\(10 10 14(?: \/ ([\d.]+))?\)\s*(.*)$/.exec(part);
    return stop ? [{ alpha: stop[1] === undefined ? 1 : Number(stop[1]), at: stop[2] }] : [];
  });
}
const textColours = () => {
  const base = block('(min-width: 900px)');
  const scene = rule(base, '.game-scene');
  return {
    title: '#ffffff',
    secondary: /--label-2:\s*([^;]+);/.exec(scene)![1],
    meta: /color:\s*([^;]+);/.exec(rule(base, '.game-scene-meta'))![1],
    synopsis: /color:\s*([^;]+);/.exec(rule(base, '.game-scene-synopsis'))![1],
  };
};
const over = (alpha: number) => `rgba(10, 10, 14, ${alpha})`;
const rgba = (value: string) => value.replace(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/, 'rgba($1, $2, $3, $4)');

test('wide screens: the veil under every line of hero text keeps it readable over a white scene', () => {
  const wide = block('(min-width: 1200px)');
  const stops = veilStops(wide);
  const edge = stops.findIndex(({ at }) => at === 'calc(var(--scene-inset) + var(--scene-text-end))');
  assert.ok(edge > 0, 'the veil is tied to the end of the text block');
  const weakest = Math.min(...stops.slice(0, edge + 1).map(({ alpha }) => alpha));
  for (const [name, colour] of Object.entries(textColours())) {
    const ratio = contrastRatio(rgba(colour), over(weakest), WHITE_SCENE);
    assert.ok(ratio >= CONTRAST_BODY_TEXT, `${name}: ${ratio.toFixed(2)}`);
  }
});

test('wide screens: the text block ends before the veil starts to thin', () => {
  const base = block('(min-width: 900px)');
  for (const [media, end] of [['(min-width: 1200px)', 960], ['(min-width: 1800px)', 1060]] as const) {
    const source = block(media);
    const columns = /grid-template-columns:\s*(\d+)px minmax/.exec(rule(source, '.game-scene-inner'))![1];
    const gap = px(rule(media === '(min-width: 1200px)' ? source : block('(min-width: 1200px)'), '.game-scene-inner'), 'gap');
    const width = px(media === '(min-width: 1800px)' ? rule(source, '.game-scene-text') : rule(base, '.game-scene-text'), 'max-width');
    assert.equal(css.includes(`--scene-text-end: ${end}px`), true, media);
    assert.ok(PAGE_X + Number(columns) + gap + width <= end, `${media}: ${PAGE_X} + ${columns} + ${gap} + ${width} > ${end}`);
  }
});

test('narrow desktops: the vertical veil is dark enough where the text starts', () => {
  const base = block('(min-width: 900px)');
  const stops = veilStops(base);
  const top = Number(/padding:\s*(\d+)px/.exec(rule(base, '.game-scene-inner'))![1]);
  const below = stops.filter(({ at }) => at === '' || at.endsWith('%') || Number.parseInt(at) >= top);
  assert.ok(stops.some(({ at }) => at === `${top}px`), 'a stop sits where the text can start');
  const alpha = Math.min(...below.map(({ alpha }) => alpha));
  for (const [name, colour] of Object.entries(textColours())) {
    const ratio = contrastRatio(rgba(colour), over(alpha), WHITE_SCENE);
    assert.ok(ratio >= CONTRAST_BODY_TEXT, `${name}: ${ratio.toFixed(2)}`);
  }
});
