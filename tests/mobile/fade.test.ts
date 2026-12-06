import assert from 'node:assert/strict';
import { test } from 'node:test';
import { themePalettes } from '../../apps/mobile/src/theme/palette';
import { fadeImage } from '../../apps/mobile/src/components/fade-core';

test('the game page picture fades from clear to the page colour', () => {
  const image = fadeImage('#08080a');
  assert.match(image, /^linear-gradient\(to bottom, #08080a00 0%, /);
  assert.match(image, /, #08080aff 100%\)$/);
});

test('every theme background is a six-digit colour, so the fade can add its transparency', () => {
  for (const { background } of Object.values(themePalettes)) assert.match(background, /^#[0-9a-f]{6}$/i);
});
