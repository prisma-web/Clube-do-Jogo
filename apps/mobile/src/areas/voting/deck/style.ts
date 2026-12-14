import { QUICK_DECK_ENTRANCE } from '@clube-do-jogo/domain';

export const DECK_STYLE = {
  frame: { width: 0.044, radius: 0.068, holo: 0.5 },
  foil: { strength: 1, moving: 1.15, edgeMoving: 0.7, glareMoving: 1.05, sheen: 0.14, sweep: 1.3, response: 2.5 },
  tilt: { degrees: 6, foil: 0.8, range: 14, recenter: 0.008, smoothing: 0.3, deadband: 0.012 },
  stack: [
    { x: 0, y: 0, rotate: 0, scale: 1 },
    { x: 0, y: 9, rotate: 0, scale: 0.965 },
    { x: 0, y: 18, rotate: 0, scale: 0.93 },
  ],
  dim: [0, 0.3, 0.52],
  particles: { reach: 1.15, wisps: 28, wispSize: 84, streaks: 24, streakSize: 128, dust: 18, dustSize: 70 },
  charge: { shake: 3.2, glow: 0.32, ring: 0.8, ringFrom: 1.35, ringTo: 0.18, snap: 140, hidden: 220, crouch: 90 },
  burst: { hold: 50, flash: 0.36, flashLife: 140, ring: 0.9, life: 460, kick: 5, kickLife: 170 },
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

export const DECK_FINALE = {
  life: 2600,
  impactAt: 300,
  hold: 50,
  glow: 0.36,
  flash: 0.34,
  flashLife: 160,
  ring: 0.95,
  ringLife: 560,
  settleAt: 900,
  settleLife: 800,
  settle: 0.3,
  kick: 7,
  kickLife: 190,
  wisps: 22,
  wispSize: 80,
  streaks: 34,
  streakSize: 190,
  streakLife: 540,
  dust: 28,
  dustSize: 64,
  dustLife: 1500,
  cards: 6,
  cardScale: 0.2,
  cardStagger: 22,
  launch: 1.02,
  spread: 0.56,
  gravity: 2.3,
} as const;

export const DECK_FINALE_BEATS = [
  { at: 40, haptic: 'tick' },
  { at: 150, haptic: 'tick' },
  { at: 230, haptic: 'light' },
  { at: DECK_FINALE.impactAt, haptic: 'lift' },
] as const;

export const DECK_BEATS = [
  { at: 60, haptic: 'tick' },
  { at: 250, haptic: 'tick' },
  { at: 400, haptic: 'tick' },
  { at: 500, haptic: 'light' },
  { at: 580, haptic: 'light' },
  { at: 640, haptic: 'light' },
  { at: DECK_TIMELINE.burstAt, haptic: 'lift' },
  { at: DECK_TIMELINE.fanAt + DECK_TIMELINE.fanDuration, haptic: 'light' },
] as const;
