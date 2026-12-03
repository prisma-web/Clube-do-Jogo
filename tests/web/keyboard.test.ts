import { expect, test } from '@playwright/test';
import { createKeyboardTracker, nextTypingState, type TypingState } from '../../apps/web/src/lib/keyboard';

const android = (width: number, height: number) => ({ width, height, visualHeight: height, visualTop: 0, scale: 1 });

test('Android: the layout viewport shrinking at the same width is the keyboard', () => {
  const read = createKeyboardTracker();
  expect(read(android(384, 832))).toEqual({ open: false, overlay: 0, shrink: 0 });
  expect(read(android(384, 502))).toEqual({ open: true, overlay: 0, shrink: 330 });
  expect(read(android(384, 462))).toEqual({ open: true, overlay: 0, shrink: 370 });
  expect(read(android(384, 832))).toEqual({ open: false, overlay: 0, shrink: 0 });
});

test('Android: the address bar showing or hiding is not a keyboard', () => {
  const read = createKeyboardTracker();
  read(android(384, 760));
  expect(read(android(384, 816)).open).toBe(false);
  expect(read(android(384, 760)).open).toBe(false);
  expect(read(android(384, 430))).toEqual({ open: true, overlay: 0, shrink: 386 });
});

test('Android: a keyboard that resizes the page in steps opens once it passed the threshold', () => {
  const read = createKeyboardTracker();
  read(android(384, 832));
  expect(read(android(384, 760)).open).toBe(false);
  expect(read(android(384, 640)).open).toBe(true);
  expect(read(android(384, 502)).shrink).toBe(330);
  expect(read(android(384, 600)).open).toBe(true);
  expect(read(android(384, 700)).open).toBe(false);
});

test('rotating with the keyboard up keeps it up; it closes when the page grows back', () => {
  const read = createKeyboardTracker();
  read(android(384, 832));
  read(android(384, 502));
  expect(read(android(832, 180))).toEqual({ open: true, overlay: 0, shrink: 0 });
  expect(read(android(832, 384))).toEqual({ open: false, overlay: 0, shrink: 0 });
  expect(read(android(832, 180))).toEqual({ open: true, overlay: 0, shrink: 204 });
  read(android(832, 384));
  expect(read(android(384, 832))).toEqual({ open: false, overlay: 0, shrink: 0 });
});

test('iOS: the keyboard covers the bottom of an unchanged layout viewport', () => {
  const read = createKeyboardTracker();
  const ios = (visualHeight: number, visualTop = 0, scale = 1) => ({ width: 390, height: 844, visualHeight, visualTop, scale });
  expect(read(ios(844))).toEqual({ open: false, overlay: 0, shrink: 0 });
  expect(read(ios(508))).toEqual({ open: true, overlay: 336, shrink: 0 });
  expect(read(ios(508, 120)).overlay).toBe(216);
  expect(read(ios(422, 0, 2)).open).toBe(false);
  expect(read(ios(800)).open).toBe(false);
});

test('typing: on with the focus, off when the keyboard is put away or the focus leaves', () => {
  let state: TypingState = { typing: false, seen: false };
  const step = (focused: boolean, open: boolean) => (state = nextTypingState(state, focused, open)).typing;

  expect(step(true, false)).toBe(true);
  expect(step(true, true)).toBe(true);
  expect(step(true, false)).toBe(false);
  expect(step(true, true)).toBe(true);
  expect(step(false, true)).toBe(false);
  expect(step(false, false)).toBe(false);
  expect(step(true, false)).toBe(true);
  expect(step(true, false)).toBe(true);
});
