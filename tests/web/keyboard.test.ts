import { expect, test } from '@playwright/test';
import { createKeyboardTracker, nextTypingState, type TypingState } from '../../apps/web/src/lib/keyboard';

// The on-screen keyboard as the viewport shows it (docs/design-system.md › Celulares pequenos › Teclado na tela).
// Galaxy A54 in the installed app: 384 × 832 layout viewport; the keyboard takes about 330 px.

const android = (width: number, height: number) => ({ width, height, visualHeight: height, visualTop: 0, scale: 1 });

test('Android: the layout viewport shrinking at the same width is the keyboard', () => {
  const read = createKeyboardTracker();
  expect(read(android(384, 832))).toEqual({ open: false, overlay: 0, shrink: 0 });
  expect(read(android(384, 502))).toEqual({ open: true, overlay: 0, shrink: 330 });
  // The suggestion strip appears: still open, a little shorter.
  expect(read(android(384, 462))).toEqual({ open: true, overlay: 0, shrink: 370 });
  expect(read(android(384, 832))).toEqual({ open: false, overlay: 0, shrink: 0 });
});

test('Android: the address bar showing or hiding is not a keyboard', () => {
  const read = createKeyboardTracker();
  read(android(384, 760));
  expect(read(android(384, 816)).open).toBe(false);
  expect(read(android(384, 760)).open).toBe(false);
  // Opened with the address bar visible, measured from the tallest height seen.
  expect(read(android(384, 430))).toEqual({ open: true, overlay: 0, shrink: 386 });
});

test('Android: a keyboard that resizes the page in steps opens once it passed the threshold', () => {
  const read = createKeyboardTracker();
  read(android(384, 832));
  expect(read(android(384, 760)).open).toBe(false);
  expect(read(android(384, 640)).open).toBe(true);
  expect(read(android(384, 502)).shrink).toBe(330);
  // Closing in steps: still open until it grew past the threshold from the shortest height.
  expect(read(android(384, 600)).open).toBe(true);
  expect(read(android(384, 700)).open).toBe(false);
});

test('rotating with the keyboard up keeps it up; it closes when the page grows back', () => {
  const read = createKeyboardTracker();
  read(android(384, 832));
  read(android(384, 502));
  // Landscape with the keyboard: the height without it is unknown, so nothing is added back.
  expect(read(android(832, 180))).toEqual({ open: true, overlay: 0, shrink: 0 });
  expect(read(android(832, 384))).toEqual({ open: false, overlay: 0, shrink: 0 });
  expect(read(android(832, 180))).toEqual({ open: true, overlay: 0, shrink: 204 });
  // Back to portrait with the keyboard closed.
  read(android(832, 384));
  expect(read(android(384, 832))).toEqual({ open: false, overlay: 0, shrink: 0 });
});

test('iOS: the keyboard covers the bottom of an unchanged layout viewport', () => {
  const read = createKeyboardTracker();
  const ios = (visualHeight: number, visualTop = 0, scale = 1) => ({ width: 390, height: 844, visualHeight, visualTop, scale });
  expect(read(ios(844))).toEqual({ open: false, overlay: 0, shrink: 0 });
  expect(read(ios(508))).toEqual({ open: true, overlay: 336, shrink: 0 });
  // Safari scrolled the visual viewport to the field: the covered part is what is below it.
  expect(read(ios(508, 120)).overlay).toBe(216);
  // Pinch zoom shrinks the visual viewport too, but it is not a keyboard.
  expect(read(ios(422, 0, 2)).open).toBe(false);
  // A few px of rounding are not a keyboard.
  expect(read(ios(800)).open).toBe(false);
});

test('typing: on with the focus, off when the keyboard is put away or the focus leaves', () => {
  let state: TypingState = { typing: false, seen: false };
  const step = (focused: boolean, open: boolean) => (state = nextTypingState(state, focused, open)).typing;

  // Focus: the tab bar steps aside before the keyboard finishes opening.
  expect(step(true, false)).toBe(true);
  expect(step(true, true)).toBe(true);
  // Android's Back hides the keyboard but keeps the focus: the tab bar comes back.
  expect(step(true, false)).toBe(false);
  // Tapping the field again raises the keyboard.
  expect(step(true, true)).toBe(true);
  // The focus leaves.
  expect(step(false, true)).toBe(false);
  expect(step(false, false)).toBe(false);
  // A hardware keyboard (no on-screen one ever shows): the flag follows the focus.
  expect(step(true, false)).toBe(true);
  expect(step(true, false)).toBe(true);
});
