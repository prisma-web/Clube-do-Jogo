import { BRAND_BUTTONS } from './brand-mark';

export type BrandSlot = 0 | 1 | 2 | 3;

export const BRAND_SLOT_COLORS = BRAND_BUTTONS.map((button) => button.color);

export const BRAND_PRESS = { downMs: 70, depth: 0.55, squashX: 1.05, squashY: 0.93, upMs: 320, chargedUpMs: 120, chargedDepth: 0.12 } as const;

export const BRAND_PULSE = { from: 1.04, reach: 1.55, ms: 650, alpha: 0.9 } as const;

export const BRAND_FINISH = { downMs: 80, depth: 0.6, flash: 0.8, reach: 1.4, pulseMs: 520, alpha: 0.7, upMs: 220, restMs: 60, gatherMs: 210, gatherScale: 0.45, fadeMs: 180, fadeScale: 0.6 } as const;

export const BRAND_MINI_PULSE = { ms: 420, from: 1.05, to: 1.9, alpha: 0.9 } as const;

export const BRAND_SWAP_SCALE = { over: 0.2, under: 0.28 } as const;

export const BRAND_CHARGE = { startMs: 150, fullMs: 1000, steps: 4, trembleFrom: 0.6 } as const;

export const BRAND_BUTTON_PULSE = { reachPx: 18, chargeReachPx: 26, ms: 600, chargeMs: 250, width: 3, chargeWidth: 3, alpha: 0.95, echoFrom: 0.5, echoDelayMs: 90, echoReachPx: 12, echoChargeReachPx: 18, echoMs: 550, echoChargeMs: 200, echoAlpha: 0.55, previewAlpha: 0.55 } as const;

export const BRAND_SOUND = { volume: 0.5, gain: 0.35, chargeGain: 0.6 } as const;

export type BrandSoundLevel = 'normal' | 'medium' | 'strong';
export type BrandStrikeHaptic = 'light' | 'lift' | 'strong';

export const BRAND_SOUND_PREF = 'clube-do-jogo:sounds';

export function brandCharge(heldMs: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (heldMs - BRAND_CHARGE.startMs) / (BRAND_CHARGE.fullMs - BRAND_CHARGE.startMs)));
}

export function brandChargeStep(charge: number): number {
  'worklet';
  return Math.floor(charge * BRAND_CHARGE.steps + 1e-6);
}

export function brandSoundLevel(charge: number): BrandSoundLevel {
  if (charge >= 0.95) return 'strong';
  return charge >= 0.34 ? 'medium' : 'normal';
}

export function brandStrikeHaptic(charge: number): BrandStrikeHaptic {
  if (charge >= 0.95) return 'strong';
  return charge >= 0.34 ? 'lift' : 'light';
}

export function brandStrikeVibrationMs(charge: number): number {
  return Math.round(10 + 30 * charge);
}

export interface BrandRing {
  delayMs: number;
  ms: number;
  reach: number;
  alpha: number;
  width: number;
}

export function brandLogoRings(charge = 0): BrandRing[] {
  'worklet';
  const first = { delayMs: 0, ms: BRAND_PULSE.ms + 250 * charge, reach: BRAND_PULSE.reach + 0.5 * charge, alpha: BRAND_PULSE.alpha, width: 1 + 1.2 * charge };
  if (charge <= BRAND_BUTTON_PULSE.echoFrom) return [first];
  return [first, { delayMs: BRAND_BUTTON_PULSE.echoDelayMs, ms: 600 + 200 * charge, reach: 1.35 + 0.4 * charge, alpha: 0.55, width: 1 }];
}

export function brandButtonRings(charge = 0): BrandRing[] {
  'worklet';
  const p = BRAND_BUTTON_PULSE;
  const first = { delayMs: 0, ms: p.ms + p.chargeMs * charge, reach: p.reachPx + p.chargeReachPx * charge, alpha: p.alpha, width: p.width + p.chargeWidth * charge };
  if (charge <= p.echoFrom) return [first];
  return [first, { delayMs: p.echoDelayMs, ms: p.echoMs + p.echoChargeMs * charge, reach: p.echoReachPx + p.echoChargeReachPx * charge, alpha: p.echoAlpha, width: p.width }];
}

export function brandRingsMs(rings: readonly BrandRing[]): number {
  return Math.max(...rings.map((ring) => ring.delayMs + ring.ms));
}

export function easeInCubic(t: number): number {
  'worklet';
  return t * t * t;
}

export function easeOutQuad(t: number): number {
  'worklet';
  return 1 - (1 - t) * (1 - t);
}

export function easeInOutCubic(t: number): number {
  'worklet';
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeBack(t: number): number {
  'worklet';
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}

export function brandRingAt(ring: BrandRing, elapsedMs: number): { progress: number; alpha: number } | null {
  'worklet';
  const t = (elapsedMs - ring.delayMs) / ring.ms;
  if (t < 0 || t >= 1) return null;
  const e = easeOutQuad(t);
  return { progress: e, alpha: ring.alpha * (1 - e) };
}

export function brandBandSlot(x: number, y: number): BrandSlot {
  'worklet';
  const quarter = (Math.atan2(y, x) / (Math.PI / 2) + 1 + 4) % 4;
  return (Math.round(quarter) % 4) as BrandSlot;
}

export function brandPerimeterBand(fraction: number): BrandSlot {
  return (Math.floor(((fraction % 1) + 1) % 1 * 4 + 0.5) % 4) as BrandSlot;
}

type Key = 'u' | 'r' | 'd' | 'l';
type Step = readonly [keys: string, gapMs: number, options?: { down?: number; up?: number; hold?: number; depth?: number }];

const KEY_SLOT: Record<Key, BrandSlot> = { u: 0, r: 1, d: 2, l: 3 };
const MASH = { down: 28, up: 70 } as const;

export const BRAND_COMBOS: readonly { name: string; steps: readonly Step[] }[] = [
  { name: 'Pulo duplo', steps: [['d', 70], ['d', 0]] },
  { name: 'Pulo + ataque no ar', steps: [['d', 90], ['l', 0]] },
  { name: 'Sequência leve', steps: [['l', 30], ['l', 30], ['l', 0]] },
  { name: 'Leve, leve, pesado', steps: [['l', 25], ['l', 110], ['r', 0]] },
  { name: 'Pulo + pesado', steps: [['d', 120], ['r', 0]] },
  { name: 'Golpe carregado', steps: [['r', 0, { hold: 520, depth: 0.62 }]] },
  { name: 'Usar item e atacar', steps: [['u', 200], ['l', 20], ['l', 0]] },
  { name: 'Martelar', steps: Array.from({ length: 7 }, () => ['l', 0, MASH] as const) },
  { name: 'Pulo, ar, ar', steps: [['d', 80], ['l', 20], ['l', 0]] },
  { name: 'Agarrar', steps: [['lr', 0, { depth: 0.6 }]] },
  { name: 'Especial', steps: [['dr', 0, { depth: 0.6, hold: 220 }]] },
  { name: 'Corre e pula', steps: [['l', 20], ['l', 120], ['d', 0]] },
  { name: 'Combo longo', steps: [['l', 20], ['l', 20], ['l', 90], ['d', 60], ['l', 20], ['l', 140], ['r', 0]] },
  { name: 'Esquiva e contra-ataque', steps: [['d', 40], ['d', 160], ['r', 0]] },
];

export type BrandMove = { kind: 'swap'; a: BrandSlot; b: BrandSlot; ms: number } | { kind: 'spin'; dir: 1 | -1; ms: number };

export const BRAND_MOVES: readonly BrandMove[] = [
  { kind: 'swap', a: 0, b: 2, ms: 480 },
  { kind: 'swap', a: 3, b: 1, ms: 480 },
  { kind: 'swap', a: 2, b: 3, ms: 430 },
  { kind: 'swap', a: 0, b: 1, ms: 430 },
  { kind: 'swap', a: 1, b: 2, ms: 430 },
  { kind: 'swap', a: 3, b: 0, ms: 430 },
  { kind: 'spin', dir: 1, ms: 460 },
  { kind: 'spin', dir: -1, ms: 460 },
];

export const BRAND_PLAY = { leadMs: 120, comboTempoMin: 0.6, comboTempoSpan: 0.7, jitter: 0.45, gapJitter: 0.6, holdJitter: 0.3, afterComboMs: 240, afterMoveMs: 280, baseDown: 45, baseUp: 120, baseDepth: 0.66, upShare: 0.35, holdSink: 0.06, minPlanMs: 16000 } as const;

export interface BrandPress {
  at: number;
  slot: BrandSlot;
  down: number;
  hold: number;
  up: number;
  depth: number;
}

export interface BrandTimedMove {
  at: number;
  ms: number;
  kind: 'swap' | 'spin';
  a: BrandSlot;
  b: BrandSlot;
  dir: 1 | -1;
}

export interface BrandPlan {
  presses: BrandPress[];
  moves: BrandTimedMove[];
  durationMs: number;
  combos: string[];
}

function pickOther<T>(items: readonly T[], last: T | undefined, random: () => number): T {
  const pool = items.filter((item) => item !== last);
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

export function planBrandPlay(random: () => number = Math.random, minMs: number = BRAND_PLAY.minPlanMs): BrandPlan {
  const p = BRAND_PLAY;
  const jit = (value: number, spread: number = p.jitter) => value * (1 - spread + random() * 2 * spread);
  const presses: BrandPress[] = [];
  const moves: BrandTimedMove[] = [];
  const combos: string[] = [];
  let t: number = p.leadMs;
  let lastCombo: (typeof BRAND_COMBOS)[number] | undefined;
  let lastMove: BrandMove | undefined;
  while (t < minMs) {
    const combo = pickOther(BRAND_COMBOS, lastCombo, random);
    lastCombo = combo;
    combos.push(combo.name);
    const tempo = p.comboTempoMin + random() * p.comboTempoSpan;
    for (const [keys, gap, options] of combo.steps) {
      const down = jit((options?.down ?? p.baseDown) * tempo);
      const up = jit((options?.up ?? p.baseUp) * tempo);
      const hold = options?.hold ? jit(options.hold, p.holdJitter) : 0;
      const depth = options?.depth ?? p.baseDepth;
      for (const key of keys) presses.push({ at: t, slot: KEY_SLOT[key as Key], down, hold, up, depth });
      t += down + hold + up * p.upShare;
      if (gap) t += jit(gap * tempo, p.gapJitter);
    }
    t += jit(p.afterComboMs);
    const move = pickOther(BRAND_MOVES, lastMove, random);
    lastMove = move;
    moves.push(move.kind === 'swap' ? { at: t, ms: move.ms, kind: 'swap', a: move.a, b: move.b, dir: 1 } : { at: t, ms: move.ms, kind: 'spin', a: 0, b: 0, dir: move.dir });
    t += move.ms + jit(p.afterMoveMs);
  }
  return { presses, moves, durationMs: t, combos };
}

export const BRAND_HOME: readonly (readonly [number, number])[] = BRAND_BUTTONS.map((button) => [button.x, button.y] as const);

function applyMove(slots: number[], move: BrandTimedMove) {
  'worklet';
  for (let i = 0; i < 4; i++) {
    const s = slots[i];
    if (move.kind === 'spin') slots[i] = (s + move.dir + 4) % 4;
    else if (s === move.a) slots[i] = move.b;
    else if (s === move.b) slots[i] = move.a;
  }
}

function slotsAt(plan: BrandPlan, loops: number, time: number): number[] {
  'worklet';
  const slots = [0, 1, 2, 3];
  for (let k = 0; k < loops; k++) for (const move of plan.moves) applyMove(slots, move);
  for (const move of plan.moves) {
    if (move.at + move.ms > time) break;
    applyMove(slots, move);
  }
  return slots;
}

function pressScale(press: BrandPress, t: number): { scale: number; flash: number } | null {
  'worklet';
  const local = t - press.at;
  if (local < 0) return null;
  if (local < press.down) {
    const e = easeInCubic(local / press.down);
    return { scale: 1 + (press.depth - 1) * e, flash: 0.8 * e };
  }
  if (local < press.down + press.hold) {
    const h = (local - press.down) / press.hold;
    return { scale: press.depth - BRAND_PLAY.holdSink * h, flash: 0.8 + 0.2 * h };
  }
  const u = (local - press.down - press.hold) / press.up;
  if (u >= 1) return null;
  const from = press.depth - (press.hold ? BRAND_PLAY.holdSink : 0);
  return { scale: from + (1 - from) * easeBack(u), flash: 0.8 * (1 - u) };
}

export interface BrandPose {
  x: number[];
  y: number[];
  scale: number[];
  flash: number[];
  over: number;
  settled: number[];
  rings: { x: number; y: number; progress: number; alpha: number; button: number }[];
}

export function brandPlayPose(plan: BrandPlan, timeMs: number, loopCap = 12): BrandPose {
  'worklet';
  const loops = Math.floor(timeMs / plan.durationMs);
  const t = timeMs - loops * plan.durationMs;
  const loopsMod = loops % loopCap;
  const slots = slotsAt(plan, loopsMod, t);
  const settled = [...slots];
  const x = [0, 0, 0, 0];
  const y = [0, 0, 0, 0];
  const scale = [1, 1, 1, 1];
  const flash = [0, 0, 0, 0];
  let over = -1;
  for (let i = 0; i < 4; i++) {
    x[i] = BRAND_HOME[slots[i]][0];
    y[i] = BRAND_HOME[slots[i]][1];
  }
  for (const move of plan.moves) {
    if (move.at > t) break;
    if (move.at + move.ms <= t) continue;
    const before = slotsAt(plan, loopsMod, move.at);
    const e = easeInOutCubic((t - move.at) / move.ms);
    if (e < 0.5) for (let i = 0; i < 4; i++) settled[i] = before[i];
    for (let i = 0; i < 4; i++) {
      const from = before[i];
      if (move.kind === 'spin') {
        const angle = Math.atan2(BRAND_HOME[from][1], BRAND_HOME[from][0]) + (move.dir * Math.PI * e) / 2;
        x[i] = Math.cos(angle);
        y[i] = Math.sin(angle);
      } else if (from === move.a || from === move.b) {
        const to = from === move.a ? move.b : move.a;
        const k = Math.sin(Math.PI * e);
        x[i] = BRAND_HOME[from][0] + (BRAND_HOME[to][0] - BRAND_HOME[from][0]) * e;
        y[i] = BRAND_HOME[from][1] + (BRAND_HOME[to][1] - BRAND_HOME[from][1]) * e;
        if (from === move.a) {
          scale[i] = 1 + BRAND_SWAP_SCALE.over * k;
          over = i;
        } else scale[i] = 1 - BRAND_SWAP_SCALE.under * k;
      }
    }
  }
  const rings: BrandPose['rings'] = [];
  for (const press of plan.presses) {
    if (press.at > t) break;
    if (t - press.at > press.down + press.hold + Math.max(press.up, BRAND_MINI_PULSE.ms)) continue;
    const owner = slotsAt(plan, loopsMod, press.at).indexOf(press.slot);
    const state = pressScale(press, t);
    if (state) {
      scale[owner] = Math.min(scale[owner], state.scale);
      flash[owner] = Math.max(flash[owner], state.flash);
    }
    const ring = (t - press.at - press.down) / BRAND_MINI_PULSE.ms;
    if (ring >= 0 && ring < 1) {
      const e = easeOutQuad(ring);
      rings.push({ x: BRAND_HOME[press.slot][0], y: BRAND_HOME[press.slot][1], progress: e, alpha: BRAND_MINI_PULSE.alpha * (1 - e), button: owner });
    }
  }
  return { x, y, scale, flash, over, rings, settled };
}

export function brandFinishPose(elapsedMs: number): { buttonScale: number; flash: number; gather: number; markScale: number; opacity: number; done: boolean } {
  'worklet';
  const f = BRAND_FINISH;
  let t = elapsedMs;
  if (t < f.downMs) {
    const e = easeInCubic(t / f.downMs);
    return { buttonScale: 1 + (f.depth - 1) * e, flash: f.flash * e, gather: 0, markScale: 1, opacity: 1, done: false };
  }
  t -= f.downMs;
  if (t < f.upMs) {
    const u = t / f.upMs;
    return { buttonScale: f.depth + (1 - f.depth) * easeBack(u), flash: f.flash * (1 - u), gather: 0, markScale: 1, opacity: 1, done: false };
  }
  t -= f.upMs + f.restMs;
  if (t < 0) return { buttonScale: 1, flash: 0, gather: 0, markScale: 1, opacity: 1, done: false };
  if (t < f.gatherMs) {
    const e = easeInCubic(t / f.gatherMs);
    return { buttonScale: 1 + (f.gatherScale - 1) * e, flash: 0, gather: e, markScale: 1, opacity: 1, done: false };
  }
  t -= f.gatherMs;
  const e = easeInCubic(Math.min(1, t / f.fadeMs));
  return { buttonScale: f.gatherScale, flash: 0, gather: 1, markScale: 1 + (f.fadeScale - 1) * e, opacity: 1 - e, done: t >= f.fadeMs };
}

export const BRAND_FINISH_MS = BRAND_FINISH.downMs + BRAND_FINISH.upMs + BRAND_FINISH.restMs + BRAND_FINISH.gatherMs + BRAND_FINISH.fadeMs;
export const BRAND_FINISH_PULSE_AT = BRAND_FINISH.downMs;

export function brandPressPose(elapsedMs: number, charge = 0, from?: { scale: number; squashX: number; squashY: number }): { scale: number; flash: number; squashX: number; squashY: number } {
  'worklet';
  const p = BRAND_PRESS;
  const upMs = p.upMs + p.chargedUpMs * charge;
  let t = elapsedMs;
  if (!from) {
    if (t < p.downMs) {
      const e = easeInCubic(t / p.downMs);
      return { scale: 1 + (p.depth - 1) * e, flash: e, squashX: 1 + (p.squashX - 1) * e, squashY: 1 + (p.squashY - 1) * e };
    }
    t -= p.downMs;
  }
  const start = from ?? { scale: p.depth, squashX: p.squashX, squashY: p.squashY };
  const u = Math.min(1, t / upMs);
  const e = easeBack(u);
  return { scale: start.scale + (1 - start.scale) * e, flash: 1 - u, squashX: start.squashX + (1 - start.squashX) * e, squashY: start.squashY + (1 - start.squashY) * e };
}

export function brandHoldPose(heldMs: number): { scale: number; squashX: number; squashY: number; charge: number } {
  'worklet';
  const charge = brandCharge(heldMs);
  const e = Math.min(1, heldMs / BRAND_PRESS.downMs);
  return {
    charge,
    scale: 1 + (BRAND_PRESS.depth - BRAND_PRESS.chargedDepth * charge - 1) * e,
    squashX: 1 + (BRAND_PRESS.squashX + 0.03 * charge - 1) * e,
    squashY: 1 + (BRAND_PRESS.squashY - 0.04 * charge - 1) * e,
  };
}

export const BRAND_BUTTON_HOLD = { sinkPx: 1.5, chargeSinkPx: 1.5, shrink: 0.03, brighten: 0.12, tremblePx: 0.8, pressMs: 60 } as const;

export interface BrandTone {
  at: number;
  from: number;
  to: number;
  length: number;
  amp: number;
  wave: 'sine' | 'triangle';
}

export interface BrandPlimRecipe {
  gain: number;
  noise: { at: number; length: number; frequency: number; q: number; gain: number };
  tones: BrandTone[];
}

export function brandPlimRecipe(charge = 0): BrandPlimRecipe {
  const tones: BrandTone[] = [];
  if (charge > 0.05) tones.push({ at: 0.002, from: 590, to: 520, length: 0.1 + 0.14 * charge, amp: 0.32 * charge, wave: 'triangle' });
  tones.push({ at: 0.004, from: 1180, to: 1140, length: 0.09, amp: 0.35, wave: 'triangle' });
  tones.push({ at: 0.065, from: 1575, to: 1560, length: 0.16 + 0.22 * charge, amp: 0.28, wave: 'sine' });
  if (charge > 0.95) tones.push({ at: 0.13, from: 2360, to: 2350, length: 0.22, amp: 0.12, wave: 'sine' });
  return {
    gain: BRAND_SOUND.volume * BRAND_SOUND.gain * (1 + BRAND_SOUND.chargeGain * charge),
    noise: { at: 0, length: 0.018, frequency: 3200 - 1400 * charge, q: 1.4, gain: 0.9 + 0.5 * charge },
    tones,
  };
}

export const BRAND_SOUND_CHARGE: Record<BrandSoundLevel, number> = { normal: 0, medium: 0.6, strong: 1 };

export function roundedRectPoint(width: number, height: number, radius: number, fraction: number): { x: number; y: number } {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const straightX = width - 2 * r;
  const straightY = height - 2 * r;
  const arc = (Math.PI * r) / 2;
  const parts: ({ kind: 'line'; length: number; from: [number, number]; to: [number, number] } | { kind: 'arc'; length: number; cx: number; cy: number; start: number })[] = [
    { kind: 'line', length: straightX / 2, from: [width / 2, 0], to: [width - r, 0] },
    { kind: 'arc', length: arc, cx: width - r, cy: r, start: -Math.PI / 2 },
    { kind: 'line', length: straightY, from: [width, r], to: [width, height - r] },
    { kind: 'arc', length: arc, cx: width - r, cy: height - r, start: 0 },
    { kind: 'line', length: straightX, from: [width - r, height], to: [r, height] },
    { kind: 'arc', length: arc, cx: r, cy: height - r, start: Math.PI / 2 },
    { kind: 'line', length: straightY, from: [0, height - r], to: [0, r] },
    { kind: 'arc', length: arc, cx: r, cy: r, start: Math.PI },
    { kind: 'line', length: straightX / 2, from: [r, 0], to: [width / 2, 0] },
  ];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  let left = (((fraction % 1) + 1) % 1) * total;
  for (const part of parts) {
    if (left <= part.length || part === parts[parts.length - 1]) {
      const k = part.length ? Math.min(1, left / part.length) : 0;
      if (part.kind === 'line') return { x: part.from[0] + (part.to[0] - part.from[0]) * k, y: part.from[1] + (part.to[1] - part.from[1]) * k };
      const angle = part.start + (Math.PI / 2) * k;
      return { x: part.cx + Math.cos(angle) * r, y: part.cy + Math.sin(angle) * r };
    }
    left -= part.length;
  }
  return { x: width / 2, y: 0 };
}

export function brandRectWedges(width: number, height: number, radius: number, far = 40): { x: number; y: number }[][] {
  const cx = width / 2;
  const cy = height / 2;
  const reach = (point: { x: number; y: number }) => ({ x: cx + (point.x - cx) * far, y: cy + (point.y - cy) * far });
  return [0, 1, 2, 3].map((slot) => {
    const start = roundedRectPoint(width, height, radius, slot / 4 - 1 / 8);
    const middle = roundedRectPoint(width, height, radius, slot / 4);
    const end = roundedRectPoint(width, height, radius, slot / 4 + 1 / 8);
    return [{ x: cx, y: cy }, reach(start), reach(middle), reach(end)];
  });
}

export const BRAND_SPLASH = { background: '#0a0a0e', size: 140, revealAfterMs: 350, revealMs: 380 } as const;

export const BRAND_SOUND_COPY = { title: 'Sons', subtitle: 'O plim dos cliques principais' } as const;
