import { expect, test } from '@playwright/test';
import {
  canOverlayKeyboard,
  createKeyboardTracker,
  glideTarget,
  keyboardPixels,
  nextTypingState,
  revealDelta,
  sheetLift,
  steadyOnResize,
  steadyOnSettle,
  type TypingState,
} from '../../apps/web/src/lib/keyboard';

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

test('overlay mode only for an installed app on a touch screen with the VirtualKeyboard API', () => {
  expect(canOverlayKeyboard({ virtualKeyboard: true, coarse: true, standalone: true })).toBe(true);
  expect(canOverlayKeyboard({ virtualKeyboard: true, coarse: true, standalone: false })).toBe(false);
  expect(canOverlayKeyboard({ virtualKeyboard: true, coarse: false, standalone: true })).toBe(false);
  expect(canOverlayKeyboard({ virtualKeyboard: false, coarse: true, standalone: true })).toBe(false);
});

test('the keyboard rect is converted from device-independent pixels by the page scale', () => {
  expect(keyboardPixels(230, 1)).toBe(230);
  expect(keyboardPixels(230, 0.85)).toBe(271);
  expect(keyboardPixels(0, 1)).toBe(0);
  expect(keyboardPixels(-4, 1)).toBe(0);
  expect(keyboardPixels(300, 0)).toBe(300);
});

test('steady height: a momentary resize never moves it, a lasting one with the keyboard down does', () => {
  const start = { width: 360, height: 780 };
  const opening = steadyOnResize(start, 360, 1011);
  expect(opening).toEqual({ steady: start, settle: true });
  expect(steadyOnSettle(opening.steady, 1011, 231)).toEqual(start);
  expect(steadyOnSettle(opening.steady, 780, 0)).toEqual(start);
  const split = steadyOnResize(start, 360, 420);
  expect(split.settle).toBe(true);
  expect(steadyOnSettle(split.steady, 420, 0)).toEqual({ width: 360, height: 420 });
});

test('steady height: a new width (rotation) is taken at once', () => {
  const rotated = steadyOnResize({ width: 360, height: 780 }, 780, 360);
  expect(rotated).toEqual({ steady: { width: 780, height: 360 }, settle: false });
  expect(steadyOnResize(rotated.steady, 780, 360)).toEqual({ steady: rotated.steady, settle: false });
});

test('closing glide: the scroll goes back to where the smaller room still reaches', () => {
  expect(glideTarget(2000, 780, 300, 0)).toBe(920);
  expect(glideTarget(2000, 780, 300, 120)).toBe(1040);
  expect(glideTarget(900, 780, 300, 0)).toBe(0);
});

test('reveal: scrolls only as far as needed, never pushing the field under the top bar', () => {
  const band = { top: 64, bottom: 480 };
  expect(revealDelta({ top: 100, bottom: 140 }, band)).toBe(0);
  expect(revealDelta({ top: 600, bottom: 640 }, band)).toBe(160);
  expect(revealDelta({ top: 30, bottom: 70 }, band)).toBe(-34);
  expect(revealDelta({ top: 200, bottom: 900 }, band)).toBe(136);
  expect(revealDelta({ top: 20, bottom: 900 }, band)).toBe(-44);
});

test('typing in the overlay mode: hiding the keyboard with the field still focused ends typing', () => {
  let state: TypingState = { typing: false, seen: false };
  const step = (focused: boolean, open: boolean) => (state = nextTypingState(state, focused, open)).typing;
  expect(step(true, false)).toBe(true);
  expect(step(true, true)).toBe(true);
  expect(step(true, false)).toBe(false);
});

test('a sheet shorter than the keyboard rests on it; one with room to read stays where it is', () => {
  const short = { height: 261, bodyTop: 70, bodyHeight: 170, footer: 0, edge: 20 };
  expect(sheetLift(short, 375, 832, false)).toBe(355);
  const tall = { height: 765, bodyTop: 70, bodyHeight: 675, footer: 0, edge: 20 };
  expect(sheetLift(tall, 375, 832, false)).toBe(0);
  const middle = { height: 520, bodyTop: 70, bodyHeight: 430, footer: 0, edge: 20 };
  expect(sheetLift(middle, 375, 832, false)).toBe(245);
  expect(sheetLift({ ...middle, height: 600 }, 375, 832, true)).toBe(165);
});
