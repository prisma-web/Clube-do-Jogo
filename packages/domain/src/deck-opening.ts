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
  streamSwirl: 2.1,
  streamReach: 0.5,
  streamSpread: 0.3,
  landAt: 250,
  landStagger: 80,
  landMs: 170,
  landRingMs: 260,
  landReach: 1.1,
  landStroke: 2.4,
  landGlow: 0.16,
  bubbleAt: 400,
  bubbleMs: 170,
  bubbleFrom: 0.72,
  shakeAt: 480,
  shakeMs: 120,
  shake: 0.02,
  pressAt: 600,
  contactAt: 670,
  releaseAt: 690,
  releaseMs: 200,
  ringMs: 400,
  ringReach: 0.62,
  ringStroke: 5,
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
  glowReach: 0.5,
  glowOutMs: 100,
} as const;

export const DECK_MARK = { size: 0.56, unit: 0.56 / QUICK_CARD_MARK_SPAN, top: 0.43, buildScale: 1.75 } as const;

export function deckBirthClip(inset: number, width: number, height: number, radius: number): { x: number; y: number; radius: number } {
  'worklet';
  return { x: 0.14 * inset * width, y: 0.24 * inset * height, radius: radius + (0.44 * width - radius) * inset };
}

export const DECK_IMPACT = { hold: 50, flash: 0.36, flashMs: 140, ring: 0.9, ms: 460, kick: 5, kickMs: 170, streaks: 24, streakSize: 0.39, streakMs: 460, dust: 18, dustSize: 0.21, spread: 1, reach: 1.15, fall: 0.14 } as const;

type Values<T> = { readonly [K in keyof T]: number };

const HEAVY_SPIN = { turn: 540, lift: 80, tilt: 4, grow: 0.2 } as const;

const HEAVY_POWER = {
  orbit: 54,
  dark: 0.75,
  swell: 0.14,
  squeeze: 0.24,
  tremble: 0.023,
  kick: 8,
  kickMs: 190,
  sparks: 34,
  sparkMs: 460,
  sparkReach: 1,
  sparkSize: 0.36,
  debris: 16,
  debrisMs: 520,
  debrisSpread: 0.8,
  debrisFall: 0.18,
  debrisSize: 0.17,
  echo: 44,
  echoAfter: 110,
  echoMs: 720,
  echoReach: 1.25,
  echoSize: 0.42,
  embers: 46,
  emberMs: 820,
  emberMore: 420,
  rays: 16,
  raysMs: 950,
  rayAlpha: 0.5,
  glow: 0.8,
  glowReach: 1.5,
} as const;

export type DeckOpening = 'quick' | 'heavy';

export interface DeckShow {
  readonly enter: Values<typeof E>;
  readonly build: Values<typeof DECK_BUILD>;
  readonly impact: Values<typeof DECK_IMPACT>;
  readonly spin: Values<typeof HEAVY_SPIN> | null;
  readonly power: Values<typeof HEAVY_POWER> | null;
}

export const DECK_SHOWS: Record<DeckOpening, DeckShow> = {
  quick: { enter: E, build: DECK_BUILD, impact: DECK_IMPACT, spin: null, power: null },
  heavy: {
    enter: { ...E, flipAt: 2190, flipDuration: 900, burstAt: 2900, fanAt: 3030, topAt: 3350, buttonsAt: 3410, endAt: 4300 },
    build: {
      ...DECK_BUILD,
      streamSprites: 30,
      streamStagger: 24,
      streamsEnd: 1420,
      streamSwirl: 3.1,
      streamReach: 0.75,
      streamSpread: 0.75,
      landAt: 560,
      landStagger: 170,
      landRingMs: 380,
      landReach: 2.4,
      landStroke: 5.6,
      landGlow: 0.3,
      bubbleAt: 1130,
      shakeAt: 560,
      shakeMs: 1080,
      shake: 0.055,
      pressAt: 1640,
      contactAt: 1730,
      releaseAt: 1770,
      ringMs: 560,
      ringReach: 1.1,
      ringStroke: 17,
      flash: 0.42,
      flashMs: 180,
      growAt: 1780,
      growMs: 240,
      dealAt: 2030,
      glow: 0.7,
      glowReach: 0.75,
    },
    impact: { ...DECK_IMPACT, hold: 120, flash: 0.7, flashMs: 300, ring: 0.95, ms: 900, kick: 18, kickMs: 340, streaks: 64, streakSize: 0.6, streakMs: 700, dust: 46, dustSize: 0.26, spread: 1.05, reach: 1.5, fall: 0.45 },
    spin: HEAVY_SPIN,
    power: HEAVY_POWER,
  },
};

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

export function deckBeats({ enter, build }: DeckShow): readonly { at: number; haptic: DeckBeatHaptic }[] {
  return [
    ...BRAND_BUTTONS.map((_, slot) => ({ at: build.landAt + slot * build.landStagger, haptic: 'tick' as const })),
    { at: build.contactAt, haptic: 'light' },
    { at: enter.burstAt, haptic: 'lift' },
    { at: enter.fanAt + enter.fanDuration, haptic: 'light' },
  ];
}

export const DECK_STEP_MAX_MS = 50;
export const DECK_PERSPECTIVE = 1100;
export const DECK_CARD_GAP = 3.2;

export function deckOpeningMs(reduced: boolean, { enter }: DeckShow): number {
  'worklet';
  return reduced ? enter.reducedDuration : enter.endAt;
}

export function deckClockFix(step: number, drift: number): number {
  'worklet';
  return Math.max(-step / 2, Math.min(step, drift / 4));
}

export function advanceDeckClock(current: number, elapsed: number | null | undefined, total: number, drift = 0): number {
  'worklet';
  const step = Math.min(Math.max(0, elapsed ?? 0), DECK_STEP_MAX_MS);
  return Math.min(total, Math.max(0, current) + step + deckClockFix(step, drift));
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

export function deckLandAt(slot: number, { build }: DeckShow): number {
  'worklet';
  return build.landAt + slot * build.landStagger;
}

function growScale(t: number, b: DeckShow['build']): number {
  'worklet';
  const peakAt = b.growAt + b.growMs;
  if (t < peakAt) return b.growFrom + (b.growPeak - b.growFrom) * easeOutCubic(phase(t, b.growAt, b.growMs));
  return b.growPeak + (1 - b.growPeak) * easeOutQuad(phase(t, peakAt, b.settleMs));
}

export function deckBuildPose(t: number, behind: number, seed: number, height: number, { build: b }: DeckShow): DeckCardPose {
  'worklet';
  if (behind === 0) {
    const s = growScale(t, b);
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
  jitterX: number;
  jitterY: number;
  bubble: number;
  bubbleScale: number;
  buttons: number[];
  sink: number;
}

export function deckMarkPose(t: number, show: DeckShow): DeckMarkPose | null {
  'worklet';
  const { build: b, power } = show;
  if (t < b.landAt || t >= b.growAt + b.growMs) return null;
  const grown = easeOutCubic(phase(t, b.growAt, b.growMs));
  const card = growScale(t, b);
  const down = t < b.releaseAt ? easeInCubic(phase(t, b.pressAt, b.contactAt - b.pressAt)) : 1 - easeBack(phase(t, b.releaseAt, b.releaseMs), 2.2);
  const bubble = phase(t, b.bubbleAt, b.bubbleMs);
  const charged = t < b.pressAt ? phase(t, b.shakeAt, b.shakeMs) : 0;
  const swollen = power && t < b.contactAt ? 1 + power.swell * phase(t, b.shakeAt, b.shakeMs) - power.squeeze * phase(t, b.pressAt, b.contactAt - b.pressAt) : 1;
  const jitter = power && t < b.contactAt ? power.tremble * phase(t, b.shakeAt, b.shakeMs) * phase(t, b.shakeAt, b.shakeMs) : 0;
  const buttons = [0, 0, 0, 0];
  for (let slot = 0; slot < 4; slot++) buttons[slot] = t < deckLandAt(slot, show) ? 0 : easeBack(phase(t, deckLandAt(slot, show), b.landMs), 2.6);
  return {
    scale: (DECK_MARK.buildScale + (b.growPeak - DECK_MARK.buildScale) * grown) * (1 + b.shake * Math.sin(t * 0.09) * charged) * swollen,
    lift: t < b.growAt ? 0 : card * grown,
    jitterX: Math.sin(t * 0.13) * jitter,
    jitterY: Math.cos(t * 0.17) * jitter,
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

export function deckLandRing(t: number, slot: number, show: DeckShow): (DeckRing & { glow: number }) | null {
  'worklet';
  const { build } = show;
  const at = deckLandAt(slot, show);
  const p = phase(t, at, build.landRingMs);
  if (t < at || p >= 1) return null;
  return { radius: BRAND_SHAPE.radius * DECK_MARK.unit * DECK_MARK.buildScale * (1 + build.landReach * easeOutQuad(p)), stroke: build.landStroke * (1 - p) + 0.6, alpha: 0.9 * (1 - p), glow: 0.7 * (1 - p) };
}

export function deckContactRing(t: number, { build }: DeckShow): DeckRing | null {
  'worklet';
  const p = phase(t, build.contactAt, build.ringMs);
  if (t < build.contactAt || p >= 1) return null;
  return { radius: 0.36 + build.ringReach * easeOutCubic(p), stroke: 1.5 + build.ringStroke * (1 - p), alpha: 0.95 * (1 - p) };
}

export function deckGlow(t: number, { enter, build, power }: DeckShow): { radius: number; alpha: number } {
  'worklet';
  if (t >= enter.burstAt) {
    const left = power ? 1 - phase(t, enter.burstAt, power.raysMs) : 0;
    return { radius: power?.glowReach ?? 0, alpha: (power?.glow ?? 0) * left * left };
  }
  const built = phase(t, 0, build.pressAt);
  return { radius: 0.3 + build.glowReach * built, alpha: built * built * build.glow * (1 - phase(t, build.growAt, build.glowOutMs)) };
}

export function deckDark(t: number, { build, power }: DeckShow): number {
  'worklet';
  return power && t < build.contactAt ? power.dark * phase(t, 0, build.pressAt) : 0;
}

export function deckFlash(t: number, { enter, build, impact }: DeckShow): number {
  'worklet';
  if (t >= enter.burstAt) {
    const left = 1 - phase(t, enter.burstAt, impact.flashMs);
    return impact.flash * left * left;
  }
  const left = t >= build.contactAt ? 1 - phase(t, build.contactAt, build.flashMs) : 0;
  return build.flash * left * left;
}

export function deckKick(t: number, { enter, build, impact, power }: DeckShow): { x: number; y: number } {
  'worklet';
  if (power && t < enter.burstAt) return impactKick(t, build.contactAt, power.kickMs, power.kick);
  return impactKick(t, enter.burstAt, impact.kickMs, impact.kick);
}

export function deckShock(p: number, alpha: number): readonly [DeckRing, DeckRing] {
  'worklet';
  const out = easeOutCubic(p);
  return [
    { radius: 0.34 + 1.15 * out, stroke: 1 + 13 * (1 - p) * (1 - p), alpha: alpha * (1 - p) },
    { radius: 0.24 + 0.85 * out, stroke: 1 + 3 * (1 - p), alpha: alpha * 0.6 * (1 - p) },
  ];
}

export function deckImpactRings(t: number, { enter, impact, power }: DeckShow): readonly (DeckRing & { bright: boolean })[] {
  'worklet';
  if (t < enter.burstAt) return [];
  if (!power) {
    const p = phase(t, enter.burstAt, impact.ms);
    return p < 1 ? deckShock(p, impact.ring).map((ring) => ({ ...ring, bright: false })) : [];
  }
  return [0, 1, 2].flatMap((i) => {
    const at = enter.burstAt + i * 85;
    const p = phase(t, at, impact.ms * 0.75);
    if (t < at || p >= 1) return [];
    return { radius: 0.3 + 1.7 * (1 - i * 0.18) * easeOutCubic(p), stroke: 1 + (31 * (1 - p) * (1 - p)) / (1 + i), alpha: (impact.ring * (1 - p)) / (1 + i * 0.4), bright: i === 1 };
  });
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

export function deckFlipPose(p: number, { spin }: DeckShow): { angle: number; lift: number; tilt: number; grow: number; z: number } {
  'worklet';
  if (spin) {
    const turned = p < 0.5 ? 2 * p * p : 1 - Math.pow(1 - p, 2.6) * 3.03;
    const arc = p < 1 ? Math.sin(Math.PI * p) : 0;
    return { angle: p < 1 ? -spin.turn * (1 - Math.max(0, Math.min(1, turned))) : 0, lift: spin.lift * arc, tilt: p < 1 ? -spin.tilt * arc : 0, grow: 1 + spin.grow * arc, z: 0 };
  }
  return {
    angle: keyframes(p, FLIP_AT, [-180, -95, -14, 0]),
    lift: keyframes(p, FLIP_AT, [0, 30, 8, 0]),
    tilt: keyframes(p, FLIP_AT, [0, -4, 1.2, 0]),
    grow: keyframes(p, FLIP_AT, [1, 1 + E.flipLift, 1.03, 1]),
    z: keyframes(p, FLIP_AT, [0, 70, 20, 0]),
  };
}

export type DeckFace = 'front' | 'back';
export type DeckArt = DeckFace | 'shadow';

export const DECK_SHADOW = {
  colors: ['rgba(7, 6, 12, 0.97)', 'rgba(7, 6, 12, 0.9)', 'rgba(42, 39, 64, 0.72)', 'rgba(7, 6, 12, 0.9)', 'rgba(7, 6, 12, 0.97)'],
  stops: [0, 0.42, 0.52, 0.62, 1],
} as const;

export function deckShownSide(angle: number): { side: DeckFace; art: DeckArt } {
  'worklet';
  const side = Math.cos((angle * Math.PI) / 180) > 0 ? 'front' : 'back';
  if (side === 'back') return { side, art: 'back' };
  return { side, art: angle > -90 ? 'front' : 'shadow' };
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
