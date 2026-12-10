import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTRAST_BODY_TEXT, CONTRAST_LARGE_TEXT, contrastRatio } from '../../packages/domain/src/contrast';
import { themes } from '../../packages/domain/src/themes';
import { formatRgba, parseRgba, resolvedTokens } from '../../scripts/themes/tokens.mjs';

const CARD_SEPARATION = 1.1;

function tokensOf(id: string) {
  const { resolved } = resolvedTokens(id) as { resolved: Record<string, string> };
  return {
    color: (name: string) => {
      const value = resolved[name.replace(/^--/, '')];
      const rgba = parseRgba(value);
      if (!rgba) throw new Error(`${id} ${name} is not a colour: ${value}`);
      return formatRgba(rgba);
    },
    stops: (name: string) => resolved[name.replace(/^--/, '')].match(/#[0-9a-f]{6}/gi) ?? [],
  };
}

for (const theme of themes) {
  test(`${theme.name}: main buttons and placement medals keep their text readable`, () => {
    const { color, stops } = tokensOf(theme.id);
    const failures: string[] = [];
    const check = (ink: string, stop: string) => {
      const ratio = contrastRatio(color(ink), stop);
      if (ratio < CONTRAST_BODY_TEXT) failures.push(`${ink} on ${stop}: ${ratio.toFixed(2)}`);
    };
    const fill = stops('--button-fill');
    assert.ok(fill.length > 0);
    for (const stop of fill) check('--button-ink', stop);
    for (const place of [1, 2, 3]) {
      const medal = stops(`--medal-${place}`);
      check(`--medal-${place}-ink`, medal[Math.floor(medal.length / 2)]);
    }
    assert.deepEqual(failures, []);
  });

  test(`${theme.name}: text, icons and cards keep their contrast on every surface`, () => {
    const { color } = tokensOf(theme.id);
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
