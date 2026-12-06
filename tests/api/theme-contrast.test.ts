import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CONTRAST_BODY_TEXT, CONTRAST_LARGE_TEXT, contrastRatio } from '../../packages/domain/src/contrast';
import { themes } from '../../packages/domain/src/themes';

const styles = new URL('../../apps/web/src/styles/', import.meta.url);
const CARD_SEPARATION = 1.1;

function declarations(file: string) {
  const css = readFileSync(new URL(file, styles), 'utf8');
  const blocks = css.matchAll(/^:root(?:\([^{]*\)|[^\s{(])*\s*\{([^}]*)\}/gm);
  return Object.fromEntries(Array.from(blocks).flatMap(([, body]) => Array.from(body.matchAll(/(--[\w-]+):\s*([^;]+);/g), ([, name, value]) => [name, value])));
}

function tokensOf(id: string, scheme: 'light' | 'dark') {
  const values: Record<string, string> = { ...declarations('tokens.css'), ...declarations(`themes/${id}.css`) };
  return function color(name: string): string {
    const value = values[name].trim();
    const pair = value.match(/^light-dark\((.+?),\s*(#.+?)\)$/);
    if (pair) return pair[scheme === 'light' ? 1 : 2];
    const reference = value.match(/^var\((--[\w-]+)\)$/);
    if (reference) return color(reference[1]);
    const mix = value.match(/^color-mix\(in srgb, var\((--[\w-]+)\) (\d+)%, transparent\)$/);
    const spaced = value.match(/^rgb\((\d+) (\d+) (\d+) \/ (\d+)%\)$/);
    if (spaced) return `rgba(${spaced[1]}, ${spaced[2]}, ${spaced[3]}, ${Number(spaced[4]) / 100})`;
    if (!mix) return value;
    const [r, g, b] = color(mix[1]).match(/[0-9a-f]{2}/gi)!.map((part) => parseInt(part, 16));
    return `rgba(${r}, ${g}, ${b}, ${Number(mix[2]) / 100})`;
  };
}

function gradientStops(id: string, name: string): string[] {
  const values: Record<string, string> = { ...declarations('tokens.css'), ...declarations(`themes/${id}.css`) };
  return values[name].match(/#[0-9a-f]{6}/gi) ?? [];
}

for (const theme of themes) {
  test(`${theme.name}: main buttons and placement medals keep their text readable`, () => {
    const color = tokensOf(theme.id, theme.scheme);
    const failures: string[] = [];
    const check = (ink: string, stop: string) => {
      const ratio = contrastRatio(color(ink), stop);
      if (ratio < CONTRAST_BODY_TEXT) failures.push(`${ink} on ${stop}: ${ratio.toFixed(2)}`);
    };
    const fill = gradientStops(theme.id, '--button-fill');
    assert.ok(fill.length > 0);
    for (const stop of fill) check('--button-ink', stop);
    for (const place of [1, 2, 3]) {
      const stops = gradientStops(theme.id, `--medal-${place}`);
      check(`--medal-${place}-ink`, stops[Math.floor(stops.length / 2)]);
    }
    assert.deepEqual(failures, []);
  });

  test(`${theme.name}: text, icons and cards keep their contrast on every surface`, () => {
    const color = tokensOf(theme.id, theme.scheme);
    const failures: string[] = [];
    const check = (front: string, back: string, minimum: number) => {
      const ratio = contrastRatio(color(front), color(back));
      if (ratio < minimum) failures.push(`${front} on ${back}: ${ratio.toFixed(2)} < ${minimum}`);
    };
    for (const surface of ['--bg', '--sheet', '--bg-2', '--bg-3', '--bg-raised']) {
      for (const text of ['--label', '--label-2', '--label-3', '--accent-text']) check(text, surface, CONTRAST_BODY_TEXT);
    }
    for (const surface of ['--bg-2', '--bg-raised']) check('--label-4', surface, CONTRAST_LARGE_TEXT);
    check('--accent-fg', '--accent-solid', CONTRAST_BODY_TEXT);
    for (const surface of ['--bg', '--sheet']) check('--bg-2', surface, CARD_SEPARATION);
    assert.deepEqual(failures, []);
  });
}
