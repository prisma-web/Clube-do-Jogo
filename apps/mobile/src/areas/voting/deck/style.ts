import { QUICK_DECK_ENTRANCE } from '@clube-do-jogo/domain';

export const DECK_STYLE = {
  frame: { width: 0.044, radius: 0.068, holo: 0.5 },
  foil: { strength: 1.1, moving: 1.6, edgeMoving: 1.1, glareMoving: 1.25, sheen: 0.6, sweep: 1.3, response: 2.5 },
  tilt: { degrees: 6, foil: 1.5, range: 14, recenter: 0.008, smoothing: 0.3, deadband: 0.012 },
  stack: [
    { x: 0, y: 0, rotate: 0, scale: 1 },
    { x: 0, y: 9, rotate: 0, scale: 0.965 },
    { x: 0, y: 18, rotate: 0, scale: 0.93 },
  ],
  dim: [0, 0.3, 0.52],
  particles: { count: 96, size: 15, reach: 1.15 },
  charge: { shake: 4, glow: 0.34, hidden: 220, crouch: 90, settle: 320 },
  burst: { flash: 0.6, ring: 0.7, life: 560 },
} as const;

export const DECK_TIMELINE = {
  ...QUICK_DECK_ENTRANCE,
  chargeAt: 0,
  dealStart: 680,
  flipAt: 1400,
  burstAt: 1810,
  fanAt: 1860,
  topAt: 1920,
  buttonsAt: 1980,
} as const;

export const DECK_BEATS = [
  { at: 80, haptic: 'tick' },
  { at: 300, haptic: 'tick' },
  { at: 460, haptic: 'tick' },
  { at: 570, haptic: 'tick' },
  { at: DECK_TIMELINE.dealStart, haptic: 'light' },
  { at: DECK_TIMELINE.burstAt, haptic: 'lift' },
  { at: DECK_TIMELINE.fanAt + DECK_TIMELINE.fanDuration, haptic: 'light' },
] as const;
