/**
 * On-screen keyboard, read from the viewport sizes (no DOM here: `hooks/use-keyboard-inset.ts` feeds it).
 *
 * The root layout asks for `interactive-widget=resizes-content` (as Time Tracker does): on Android, Chrome then
 * shrinks the whole layout viewport when the keyboard opens, so `position: fixed; bottom: 0` layers, `dvh` and
 * the page itself end right above the keys, and the browser scrolls the focused field into view. Safari on iOS
 * ignores that setting and only shrinks the *visual* viewport: there the keyboard covers the bottom of the layout
 * viewport, and that covered part (`overlay`) is what fixed layers lift themselves by.
 */

export interface ViewportSample {
  /** Layout viewport (`documentElement.clientWidth` / `clientHeight`). */
  width: number;
  height: number;
  /** Visual viewport (`window.visualViewport`); the layout viewport's own values when there is none. */
  visualHeight: number;
  visualTop: number;
  scale: number;
}

export interface KeyboardReading {
  /** A keyboard is up, by either sign. */
  open: boolean;
  /** Bottom part of the layout viewport the keyboard covers (iOS): lift fixed layers by this. 0 on Android. */
  overlay: number;
  /**
   * How much the keyboard shrank the layout viewport (Android), when the height without it is known: viewport
   * units shrink by as much, so layers that must keep their size (backgrounds, the game's hero) add it back.
   */
  shrink: number;
}

/** A visual viewport shorter than the layout one by more than this is a keyboard (iOS), not a rounding. */
export const OVERLAY_MIN = 80;
/**
 * A layout viewport that changes height by more than this at the same width is the keyboard opening or closing
 * (Android). The address bar showing or hiding in a browser tab moves it by about 56 px; the smallest keyboard
 * (landscape, no suggestion strip) takes well over 150.
 */
export const RESIZE_MIN = 120;

/**
 * Follows the keyboard across samples. Android gives no absolute sign of the keyboard (the layout viewport is
 * simply shorter), so the change is what counts: shorter by more than `RESIZE_MIN` at the same width opens it,
 * taller by as much closes it. A new width (rotation, split screen) keeps the state it had: rotating with the
 * keyboard up leaves it up, and only the height without it is unknown until it closes.
 */
export function createKeyboardTracker() {
  let width = Number.NaN;
  let open = false;
  /** Tallest height seen with the keyboard closed, at this width (0: unknown). */
  let closedHeight = 0;
  /** Shortest height seen with the keyboard open, at this width. */
  let openHeight = 0;

  return function read(sample: ViewportSample): KeyboardReading {
    const covered = sample.scale > 1.01 ? 0 : sample.height - (sample.visualTop + sample.visualHeight);
    const overlay = covered > OVERLAY_MIN ? Math.round(covered) : 0;

    if (!(Math.abs(sample.width - width) < 1)) {
      width = sample.width;
      closedHeight = open ? 0 : sample.height;
      openHeight = open ? sample.height : 0;
    } else if (!open) {
      if (closedHeight && sample.height < closedHeight - RESIZE_MIN) {
        open = true;
        openHeight = sample.height;
      } else closedHeight = Math.max(closedHeight, sample.height);
    } else if (sample.height > openHeight + RESIZE_MIN) {
      open = false;
      closedHeight = sample.height;
    } else openHeight = Math.min(openHeight, sample.height);

    return {
      open: open || overlay > 0,
      overlay,
      shrink: open && closedHeight ? Math.max(0, Math.round(closedHeight - sample.height)) : 0,
    };
  };
}

/**
 * Text fields that raise the keyboard. Date, time and color inputs open the system's own picker; checkboxes,
 * buttons and the rest take no typing.
 */
export const TEXT_FIELD_SELECTOR =
  'input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"], [type="reset"], [type="color"], [type="file"], [type="image"], [type="hidden"], [type="date"], [type="time"], [type="datetime-local"], [type="month"], [type="week"]):not([readonly]), textarea:not([readonly]), [contenteditable="true"], [contenteditable=""]';

export interface TypingState {
  /** `<html data-typing>`: the tab bar and other floating chrome step aside for the keyboard. */
  typing: boolean;
  /** The keyboard has been up since this field took the focus. */
  seen: boolean;
}

/**
 * Typing = a text field has the focus on a touch screen, as long as its keyboard is up. The flag goes on with the
 * focus (before the keyboard finishes opening, so the tab bar never rides up on it) and off when the focus leaves.
 * Android's Back hides the keyboard but keeps the focus: once the keyboard was seen and is gone, the tab bar comes
 * back; tapping the field raises the keyboard again and puts it away again. Without any sign of a keyboard (a
 * hardware one) the flag just follows the focus.
 */
export function nextTypingState(previous: TypingState, focusedField: boolean, keyboardOpen: boolean): TypingState {
  if (!focusedField) return { typing: false, seen: false };
  const seen = previous.seen || keyboardOpen;
  return { typing: !seen || keyboardOpen, seen };
}
