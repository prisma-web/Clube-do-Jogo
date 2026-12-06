import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRESSED_OPACITY, pressedStyle } from '../../apps/mobile/src/theme/pressed';

test('a pressed surface keeps its own styles and dims to the shared opacity', () => {
  const base = { padding: 4 };
  const extra = { margin: 2 };
  const style = pressedStyle(base, extra);
  assert.deepEqual(style({ pressed: false, hovered: false }), [base, extra, false]);
  assert.deepEqual(style({ pressed: true, hovered: false }), [base, extra, { opacity: PRESSED_OPACITY }]);
});
