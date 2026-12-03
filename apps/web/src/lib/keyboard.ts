export interface ViewportSample {
  width: number;
  height: number;
  visualHeight: number;
  visualTop: number;
  scale: number;
}

export interface KeyboardReading {
  open: boolean;
  overlay: number;
  shrink: number;
}

export const OVERLAY_MIN = 80;
export const RESIZE_MIN = 120;

export function createKeyboardTracker() {
  let width = Number.NaN;
  let open = false;
  let closedHeight = 0;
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

export const TEXT_FIELD_SELECTOR =
  'input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"], [type="reset"], [type="color"], [type="file"], [type="image"], [type="hidden"], [type="date"], [type="time"], [type="datetime-local"], [type="month"], [type="week"]):not([readonly]), textarea:not([readonly]), [contenteditable="true"], [contenteditable=""]';

export interface TypingState {
  typing: boolean;
  seen: boolean;
}

export function nextTypingState(previous: TypingState, focusedField: boolean, keyboardOpen: boolean): TypingState {
  if (!focusedField) return { typing: false, seen: false };
  const seen = previous.seen || keyboardOpen;
  return { typing: !seen || keyboardOpen, seen };
}
