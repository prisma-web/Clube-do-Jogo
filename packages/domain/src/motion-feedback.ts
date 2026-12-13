export type HapticKind = 'tick' | 'light' | 'lift' | 'done' | 'warn';

export const FEEDBACK_EVENTS = {
  select: 'tick',
  step: 'tick',
  toggle: 'light',
  checkOff: 'light',
  voteCast: 'light',
  commit: 'light',
  hold: 'lift',
  complete: 'done',
  reward: 'done',
  refuse: 'warn',
} as const satisfies Record<string, HapticKind>;

export type FeedbackEvent = keyof typeof FEEDBACK_EVENTS;

export const WEB_VIBRATION_MS: Record<HapticKind, number | readonly number[]> = {
  tick: 8,
  light: 12,
  lift: 20,
  done: [14, 60, 22],
  warn: [30, 50, 30],
};

export const FEEDBACK_MIN_GAP_MS = 40;

export function feedbackKind(event: FeedbackEvent): HapticKind {
  return FEEDBACK_EVENTS[event];
}
