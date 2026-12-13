import { QUICK_DECK_ENTRANCE } from '@clube-do-jogo/domain';

export const DECK_STYLE = {
  frame: { width: 0.044, radius: 0.068, holo: 0.5 },
  foil: { strength: 1.1, moving: 3, edgeMoving: 1.2, glareMoving: 1.8, sheen: 0.85, sweep: 1.3, response: 2.5 },
  tilt: { degrees: 6, foil: 1.5, range: 14, recenter: 0.008, smoothing: 0.3, deadband: 0.012 },
  stack: [
    { x: 0, y: 0, rotate: 0, scale: 1 },
    { x: 0, y: 9, rotate: 0, scale: 0.965 },
    { x: 0, y: 18, rotate: 0, scale: 0.93 },
  ],
  dim: [0, 0.3, 0.52],
  particles: { count: 96, size: 15, reach: 1.15 },
  charge: { shake: 3.5, glow: 0.5 },
  burst: { flash: 0.6, ring: 0.7, life: 560 },
} as const;

export const DECK_TIMELINE = {
  ...QUICK_DECK_ENTRANCE,
  chargeAt: 660,
  flipAt: 1240,
  burstAt: 1650,
  fanAt: 1700,
  topAt: 1760,
  buttonsAt: 1820,
} as const;

export const DECK_BEATS = [
  { at: DECK_TIMELINE.chargeAt, haptic: 'tick' },
  { at: DECK_TIMELINE.chargeAt + 220, haptic: 'tick' },
  { at: DECK_TIMELINE.chargeAt + 390, haptic: 'tick' },
  { at: DECK_TIMELINE.chargeAt + 510, haptic: 'light' },
  { at: DECK_TIMELINE.burstAt, haptic: 'lift' },
  { at: DECK_TIMELINE.fanAt + DECK_TIMELINE.fanDuration, haptic: 'light' },
] as const;
