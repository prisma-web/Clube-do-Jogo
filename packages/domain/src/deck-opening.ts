import { BRAND_BUTTONS, BRAND_SHAPE } from './brand-mark';
import { easeBack, easeInCubic, easeOutCubic, easeOutQuad } from './brand-motion';
import { QUICK_CARD_MARK_SPAN } from './quick-card-back';
import { QUICK_DECK_ENTRANCE as E } from './quick-voting-card';

export interface DeckPose {
  x: number;
  y: number;
  r: number;
  s: number;
}

export interface DeckCardPose extends DeckPose {
  shown: boolean;
  inset: number;
  glare: number;
}

export const DECK_BUILD = {
  streamSprites: 11,
  streamStagger: 17,
  streamLead: 60,
  streamsEnd: 560,
  landAt: 250,
  landStagger: 80,
  landMs: 170,
  landRingMs: 260,
  bubbleAt: 400,
  bubbleMs: 170,
  bubbleFrom: 0.72,
  pressAt: 600,
  contactAt: 670,
  releaseAt: 690,
  releaseMs: 200,
  ringMs: 400,
  flash: 0.16,
  flashMs: 110,
  growAt: 700,
  growMs: 190,
  growFrom: 0.42,
  growPeak: 1.05,
  settleMs: 110,
  glareMs: 200,
  dealAt: 850,
  dealStagger: 30,
  dealMs: 130,
  glow: 0.42,
  glowOutMs: 100,
} as const;

export const DECK_MARK = { size: 0.56, unit: 0.56 / QUICK_CARD_MARK_SPAN, top: 0.43, buildScale: 1.75 } as const;

export function deckBirthClip(inset: number, width: number, height: number, radius: number): { x: number; y: number; radius: number } {
  'worklet';
  return { x: 0.14 * inset * width, y: 0.24 * inset * height, radius: radius + (0.44 * width - radius) * inset };
}

export const DECK_IMPACT = { hold: 50, flash: 0.36, flashMs: 140, ring: 0.9, ms: 460, kick: 5, kickMs: 170, streaks: 24, streakSize: 0.39, dust: 18, dustSize: 0.21, reach: 1.15, fall: 0.14 } as const;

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

export type DeckBeatHaptic = 'tick' | 'light' | 'lift';

export const DECK_FINALE_BEATS: readonly { at: number; haptic: DeckBeatHaptic }[] = [
  { at: 40, haptic: 'tick' },
  { at: 150, haptic: 'tick' },
  { at: 230, haptic: 'light' },
  { at: DECK_FINALE.impactAt, haptic: 'lift' },
];

export const DECK_BEATS: readonly { at: number; haptic: DeckBeatHaptic }[] = [
  ...BRAND_BUTTONS.map((_, slot) => ({ at: DECK_BUILD.landAt + slot * DECK_BUILD.landStagger, haptic: 'tick' as const })),
  { at: DECK_BUILD.contactAt, haptic: 'light' },
  { at: E.burstAt, haptic: 'lift' },
  { at: E.fanAt + E.fanDuration, haptic: 'light' },
];

export const DECK_STEP_MAX_MS = 50;
export const DECK_PERSPECTIVE = 1100;
export const DECK_CARD_GAP = 3.2;

export function deckOpeningMs(reduced: boolean): number {
  'worklet';
  return reduced ? E.reducedDuration : E.buttonsAt + E.buttonsStagger * 2 + E.buttonsDuration;
}

export function advanceDeckClock(current: number, elapsed: number | null | undefined, total: number): number {
  'worklet';
  const step = Math.min(Math.max(0, elapsed ?? 0), DECK_STEP_MAX_MS);
  return Math.min(total, Math.max(0, current) + step);
}

export function phase(t: number, start: number, duration: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (t - start) / duration));
}

export function impactTime(t: number, at: number, hold: number): number {
  'worklet';
  return t < at ? t : Math.max(at, t - hold);
}

export function impactKick(t: number, at: number, life: number, kick: number): { x: number; y: number } {
  'worklet';
  const left = t >= at ? 1 - phase(t, at, life) : 0;
  return { x: Math.sin(t * 0.19) * left * left * kick, y: Math.cos(t * 0.27) * left * left * kick };
}

export function mixPose(from: DeckPose, to: DeckPose, p: number): DeckPose {
  'worklet';
  return { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p, r: from.r + (to.r - from.r) * p, s: from.s + (to.s - from.s) * p };
}

export function deckTightPose(seed: number): DeckPose {
  'worklet';
  return { x: ((seed % 7) - 3) * 1.1, y: (((seed >>> 3) % 5) - 2) * 1.1, r: (((seed >>> 6) % 9) - 4) * 0.56, s: 1 };
}

export function deckLandAt(slot: number): number {
  'worklet';
  return DECK_BUILD.landAt + slot * DECK_BUILD.landStagger;
}

function growScale(t: number): number {
  'worklet';
  const b = DECK_BUILD;
  const peakAt = b.growAt + b.growMs;
  if (t < peakAt) return b.growFrom + (b.growPeak - b.growFrom) * easeOutCubic(phase(t, b.growAt, b.growMs));
  return b.growPeak + (1 - b.growPeak) * easeOutQuad(phase(t, peakAt, b.settleMs));
}

export function deckBuildPose(t: number, behind: number, seed: number, height: number): DeckCardPose {
  'worklet';
  const b = DECK_BUILD;
  if (behind === 0) {
    const s = growScale(t);
    const p = easeOutCubic(phase(t, b.growAt, b.growMs));
    return { x: 0, y: (-(1 - s) * height) / 2, r: 0, s, shown: t >= b.growAt, inset: Math.max(0, 1 - p * 1.5), glare: 0.9 * (1 - phase(t, b.growAt, b.glareMs)) };
  }
  const start = b.dealAt + (behind - 1) * b.dealStagger;
  const pose = mixPose({ x: 0, y: 0, r: 0, s: 0.97 }, deckTightPose(seed), easeBack(phase(t, start, b.dealMs), 2.4));
  return { ...pose, shown: t >= start, inset: 0, glare: 0 };
}

export interface DeckMarkPose {
  scale: number;
  lift: number;
  bubble: number;
  bubbleScale: number;
  buttons: number[];
  sink: number;
}

export function deckMarkPose(t: number): DeckMarkPose | null {
  'worklet';
  const b = DECK_BUILD;
  if (t < b.landAt || t >= b.growAt + b.growMs) return null;
  const grown = easeOutCubic(phase(t, b.growAt, b.growMs));
  const card = growScale(t);
  const down = t < b.releaseAt ? easeInCubic(phase(t, b.pressAt, b.contactAt - b.pressAt)) : 1 - easeBack(phase(t, b.releaseAt, b.releaseMs), 2.2);
  const bubble = phase(t, b.bubbleAt, b.bubbleMs);
  const charged = t < b.pressAt ? phase(t, 480, 120) : 0;
  const buttons = [0, 0, 0, 0];
  for (let slot = 0; slot < 4; slot++) buttons[slot] = t < deckLandAt(slot) ? 0 : easeBack(phase(t, deckLandAt(slot), b.landMs), 2.6);
  return {
    scale: (DECK_MARK.buildScale + (b.growPeak - DECK_MARK.buildScale) * grown) * (1 + 0.02 * Math.sin(t * 0.09) * charged),
    lift: t < b.growAt ? 0 : card * grown,
    bubble: Math.min(1, bubble * 1.6),
    bubbleScale: b.bubbleFrom + (1 - b.bubbleFrom) * easeBack(bubble, 2),
    buttons,
    sink: down,
  };
}

export interface DeckRing {
  radius: number;
  stroke: number;
  alpha: number;
}

export function deckLandRing(t: number, slot: number): (DeckRing & { glow: number }) | null {
  'worklet';
  const p = phase(t, deckLandAt(slot), DECK_BUILD.landRingMs);
  if (t < deckLandAt(slot) || p >= 1) return null;
  return { radius: BRAND_SHAPE.radius * DECK_MARK.unit * DECK_MARK.buildScale * (1 + 1.1 * easeOutQuad(p)), stroke: 2.4 * (1 - p) + 0.6, alpha: 0.9 * (1 - p), glow: 0.7 * (1 - p) };
}

export function deckContactRing(t: number): DeckRing | null {
  'worklet';
  const p = phase(t, DECK_BUILD.contactAt, DECK_BUILD.ringMs);
  if (t < DECK_BUILD.contactAt || p >= 1) return null;
  return { radius: 0.36 + 0.62 * easeOutCubic(p), stroke: 1.5 + 5 * (1 - p), alpha: 0.95 * (1 - p) };
}

export function deckBuildGlow(t: number): { radius: number; alpha: number } {
  'worklet';
  const built = phase(t, 0, DECK_BUILD.pressAt);
  return { radius: 0.3 + 0.5 * built, alpha: built * built * DECK_BUILD.glow * (1 - phase(t, DECK_BUILD.growAt, DECK_BUILD.glowOutMs)) };
}

export function deckFlash(t: number): number {
  'worklet';
  if (t >= E.burstAt) {
    const left = 1 - phase(t, E.burstAt, DECK_IMPACT.flashMs);
    return DECK_IMPACT.flash * left * left;
  }
  const left = t >= DECK_BUILD.contactAt ? 1 - phase(t, DECK_BUILD.contactAt, DECK_BUILD.flashMs) : 0;
  return DECK_BUILD.flash * left * left;
}

export function deckShock(p: number, alpha: number): readonly [DeckRing, DeckRing] {
  'worklet';
  const out = easeOutCubic(p);
  return [
    { radius: 0.34 + 1.15 * out, stroke: 1 + 13 * (1 - p) * (1 - p), alpha: alpha * (1 - p) },
    { radius: 0.24 + 0.85 * out, stroke: 1 + 3 * (1 - p), alpha: alpha * 0.6 * (1 - p) },
  ];
}

function keyframes(p: number, at: readonly number[], values: readonly number[]): number {
  'worklet';
  if (p <= at[0]) return values[0];
  for (let i = 1; i < at.length; i++) {
    if (p <= at[i]) return values[i - 1] + ((values[i] - values[i - 1]) * (p - at[i - 1])) / (at[i] - at[i - 1]);
  }
  return values[values.length - 1];
}

const FLIP_AT = [0, 0.45, 0.78, 1];

export function deckFlipPose(p: number): { angle: number; lift: number; tilt: number; grow: number; z: number } {
  'worklet';
  return {
    angle: keyframes(p, FLIP_AT, [-180, -95, -14, 0]),
    lift: keyframes(p, FLIP_AT, [0, 30, 8, 0]),
    tilt: keyframes(p, FLIP_AT, [0, -4, 1.2, 0]),
    grow: keyframes(p, FLIP_AT, [1, 1 + E.flipLift, 1.03, 1]),
    z: keyframes(p, FLIP_AT, [0, 70, 20, 0]),
  };
}

export function tossedCard(index: number, t: number, width: number, height: number, fromY: number, reach: number): { x: number; y: number; turn: number; shown: boolean } {
  'worklet';
  const { cards, cardStagger, impactAt, hold, launch, spread, gravity } = DECK_FINALE;
  const start = impactAt + hold + index * cardStagger;
  const seconds = Math.max(0, t - start) / 1000;
  const fan = cards > 1 ? (index / (cards - 1)) * 2 - 1 : 0;
  const rise = launch * (index % 2 ? 1.12 : 0.92);
  const x = width * (0.5 + fan * spread * seconds);
  const y = fromY + height * (-rise * seconds + (gravity * seconds * seconds) / 2);
  return { x, y, turn: fan * (1.6 + 2.2 * seconds) * seconds, shown: t >= start && y - reach < height };
}
