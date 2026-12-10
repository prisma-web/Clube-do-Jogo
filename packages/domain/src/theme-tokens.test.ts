import assert from 'node:assert/strict';
import { test } from 'node:test';
import { themeFontFamilies, themeTokens } from './theme-tokens';
import { themes } from './themes';

test('todo tema tem tokens e toda fonte citada existe na lista de famílias', () => {
  assert.deepEqual(Object.keys(themeTokens).sort(), themes.map(theme => theme.id).sort());
  const fontKeys = new Set(Object.keys(themeFontFamilies));
  for (const [id, set] of Object.entries(themeTokens)) {
    for (const key of Object.values(set.fonts ?? {})) assert.ok(fontKeys.has(key), `${id}: ${key}`);
    for (const [name, value] of Object.entries(set.components ?? {})) {
      if (name.endsWith('-font')) assert.ok(fontKeys.has(value), `${id} ${name}: ${value}`);
    }
  }
});
