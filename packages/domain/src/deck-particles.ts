import { BRAND_BUTTONS, BRAND_SHAPE } from './brand-mark';
import { deckLandAt, DECK_MARK, phase, type DeckShow } from './deck-opening';
import { mixHex, QUICK_CARD_BACK_DOTS } from './quick-card-back';

export const PARTICLE_CELL = 128;
const CELL = PARTICLE_CELL;
const TURN = Math.PI * 2;

export const DECK_SPRITES = {
  wisp: 'M124 64C121 50 106 45 90 49C62 56 36 72 4 90C36 84 66 84 94 81C113 79 126 74 124 64Z',
  streak: 'M2 64L82 58L126 64L82 70Z',
  shard: 'M42 34L96 48L84 96L36 80Z',
  facet: 'M42 34L96 48L64 62Z',
  puff: [[42, 74, 28], [68, 54, 34], [94, 72, 26], [68, 82, 32]],
  puffLight: [[38, 66, 16], [66, 44, 21], [90, 64, 14]],
  light: '#ffffff',
  shade: '#b9b9b9',
} as const;

const DUST = '#8d8ba3';

export type DeckSprite = 'wisp' | 'streak' | 'puff' | 'shard';

export function deckPalette(accent: string) {
  const club = [accent, ...QUICK_CARD_BACK_DOTS];
  return {
    club,
    bright: club.map((color) => mixHex(color, '#ffffff', 0.45)),
    dusty: club.map((color) => mixHex(color, DUST, 0.6)),
    flash: mixHex(accent, '#ffffff', 0.3),
  };
}

export function deckDustSprite(i: number): DeckSprite {
  return i % 3 === 2 ? 'shard' : 'puff';
}

export function deckOrbitSprite(i: number): DeckSprite {
  return i % 5 ? 'wisp' : 'streak';
}

export function deckEmberSprite(i: number): DeckSprite {
  return i % 3 ? 'wisp' : 'shard';
}

export const deckStreamCount = ({ build }: DeckShow) => BRAND_BUTTONS.length * build.streamSprites;

export function deckStreamColor(i: number, { build }: DeckShow): string {
  const { color } = BRAND_BUTTONS[Math.floor(i / build.streamSprites)];
  return (i % build.streamSprites) % 4 === 3 ? mixHex(color, '#ffffff', 0.6) : color;
}

export interface Placed {
  set(scos: number, ssin: number, tx: number, ty: number): void;
}

function scatter(i: number, factor: number): number {
  'worklet';
  return (i * factor) % 1;
}

function easeOut(p: number): number {
  'worklet';
  return 1 - (1 - p) * (1 - p) * (1 - p);
}

function put(xform: Placed, size: number, angle: number, x: number, y: number) {
  'worklet';
  const scale = size / CELL;
  const scos = scale * Math.cos(angle);
  const ssin = scale * Math.sin(angle);
  xform.set(scos, ssin, x - (scos - ssin) * (CELL / 2), y - (ssin + scos) * (CELL / 2));
}

export function placeWisps(xforms: readonly Placed[], t: number, from: number, to: number, cx: number, cy: number, reach: number, size: number) {
  'worklet';
  const window = to - from;
  for (let i = 0; i < xforms.length; i++) {
    const near = scatter(i, 0.754878);
    const far = scatter(i, 0.56984);
    const start = from + near * window * 0.45;
    const p = phase(t, start, to - start);
    const base = ((i + 0.5 * far) / xforms.length) * TURN;
    const spin = i % 2 ? 1.5 : 1.15;
    const outer = reach * (0.75 + 0.55 * far);
    const q = Math.max(0, p - 0.03);
    const r = outer * (1 - 0.93 * p * p);
    const before = outer * (1 - 0.93 * q * q);
    const angle = base + p * p * spin;
    const earlier = base + q * q * spin;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r * 1.15;
    const heading = p > 0 ? Math.atan2(y - Math.sin(earlier) * before * 1.15, x - Math.cos(earlier) * before) : base + Math.PI;
    const grown = p > 0 && p < 1 ? Math.min(1, p * 3) * (1 - phase(p, 0.82, 0.18)) : 0;
    put(xforms[i], size * grown * (0.55 + 0.75 * near), heading, cx + x, cy + y);
  }
}

export function placeStreaks(xforms: readonly Placed[], t: number, at: number, life: number, cx: number, cy: number, reach: number, size: number) {
  'worklet';
  for (let i = 0; i < xforms.length; i++) {
    const near = scatter(i, 0.754878);
    const far = scatter(i, 0.56984);
    const p = phase(t, at, life * (0.6 + 0.4 * near));
    const angle = ((i + 0.8 * scatter(i, 0.324718)) / xforms.length) * TURN;
    const r = reach * (0.42 + (0.4 + 0.65 * far) * easeOut(p));
    const left = t >= at && p < 1 ? (1 - p) * (1 - p * 0.4) : 0;
    put(xforms[i], size * left * (0.5 + 0.9 * near), angle, cx + Math.cos(angle) * r, cy + Math.sin(angle) * r * 1.15);
  }
}

export function placeDust(xforms: readonly Placed[], t: number, at: number, life: number, cx: number, cy: number, spread: number, fall: number, size: number) {
  'worklet';
  for (let i = 0; i < xforms.length; i++) {
    const near = scatter(i, 0.754878);
    const far = scatter(i, 0.56984);
    const p = phase(t, at, life * (0.7 + 0.3 * near));
    const out = easeOut(p);
    const angle = ((i + far) / xforms.length) * TURN;
    const r = spread * (0.45 + (0.25 + 0.6 * far) * out);
    const lift = Math.sin(angle) < 0 ? 0.75 : 1;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r * 1.2 * lift + p * p * fall * (0.6 + 0.8 * near);
    const grown = t >= at && p < 1 ? (0.55 + 0.45 * out) * (1 - phase(p, 0.55, 0.45)) : 0;
    put(xforms[i], size * grown * (0.55 + 0.8 * near), (near - 0.5) * 0.9 + p * (far - 0.5) * 3, x, y);
  }
}

export function placeStreams(xforms: readonly Placed[], t: number, cx: number, cy: number, width: number, show: DeckShow) {
  'worklet';
  const { build: b } = show;
  const home = BRAND_SHAPE.offset * DECK_MARK.unit * DECK_MARK.buildScale * width;
  for (let i = 0; i < xforms.length; i++) {
    const slot = Math.floor(i / b.streamSprites);
    const j = i % b.streamSprites;
    const landing = deckLandAt(slot, show);
    const start = j * b.streamStagger + slot * 10 - b.streamLead;
    const end = landing + (j * (b.streamsEnd - landing)) / b.streamSprites;
    const p = phase(t, start, end - start);
    const button = BRAND_BUTTONS[slot];
    const base = Math.atan2(button.y, button.x);
    const swirl = b.streamSwirl + (scatter(j, 0.618) - 0.5) * 0.5;
    const reach = width * (b.streamReach + b.streamSpread * scatter(j, 0.57));
    const q = Math.max(0, p - 0.03);
    const left = 1 - p * p;
    const before = 1 - q * q;
    const x = Math.cos(base - left * swirl) * (home + left * reach);
    const y = Math.sin(base - left * swirl) * (home + left * reach);
    const heading = Math.atan2(y - Math.sin(base - before * swirl) * (home + before * reach), x - Math.cos(base - before * swirl) * (home + before * reach));
    const grown = p > 0 && p < 1 ? Math.min(1, p * 3) * (1 - 0.5 * phase(p, 0.75, 0.25)) : 0;
    put(xforms[i], width * (j ? 0.16 + 0.105 * scatter(j, 0.75) : 0.355) * grown, heading, cx + x, cy + y);
  }
}

function orbitPoint(i: number, t: number, pull: number, width: number): { x: number; y: number } {
  'worklet';
  const seconds = t / 1000;
  const angle = i * 2.4 + seconds * (1.2 + seconds * 1.9);
  const r = width * (0.56 + 0.34 * scatter(i, 0.56984)) * (1 - pull * pull);
  return { x: Math.cos(angle) * r, y: Math.sin(angle) * r * 1.12 };
}

export function placeOrbit(xforms: readonly Placed[], t: number, cx: number, cy: number, width: number, { build }: DeckShow) {
  'worklet';
  for (let i = 0; i < xforms.length; i++) {
    const near = scatter(i, 0.754878);
    const pullAt = build.streamsEnd - 20 + near * 70;
    const pull = phase(t, pullAt, 190);
    const born = phase(t, 120 + i * 17, 220);
    const at = orbitPoint(i, t, pull, width);
    const before = orbitPoint(i, t - 12, phase(t - 12, pullAt, 190), width);
    const grown = pull < 1 ? born * (1 + pull * 0.5) : 0;
    put(xforms[i], width * (0.1 + 0.13 * near) * grown, Math.atan2(at.y - before.y, at.x - before.x), cx + at.x, cy + at.y);
  }
}

export function placeEmbers(xforms: readonly Placed[], t: number, cx: number, cy: number, width: number, { enter, power }: DeckShow) {
  'worklet';
  if (!power) return;
  for (let i = 0; i < xforms.length; i++) {
    const near = scatter(i, 0.754878);
    const far = scatter(i, 0.56984);
    const since = t - enter.burstAt - 30 * near;
    const life = power.emberMs + power.emberMore * far;
    const seconds = Math.max(0, since) / 1000;
    const angle = ((i + near) / xforms.length) * TURN;
    const speed = 1.1 + 1.5 * far;
    const x = Math.cos(angle) * (0.27 + speed * seconds * (1 - seconds * 0.35));
    const y = Math.sin(angle) * (0.41 + speed * seconds * 0.9) - 0.32 * seconds + 1.18 * seconds * seconds;
    const heading = Math.atan2(Math.sin(angle) * speed * 0.9 - 0.32 + 2.36 * seconds, Math.cos(angle) * speed * (1 - 0.7 * seconds));
    const left = since >= 0 && since < life ? 1 - (since / life) * (since / life) : 0;
    put(xforms[i], width * (i % 3 ? 0.155 : 0.068) * left * (0.6 + 0.7 * near), heading, cx + x * width, cy + y * width);
  }
}

export function deckRays({ power }: DeckShow): readonly { from: number; to: number }[] {
  return Array.from({ length: power?.rays ?? 0 }, (_, i) => {
    const middle = (i / (power?.rays ?? 1)) * TURN;
    const half = 0.05 + 0.06 * scatter(i, 0.61);
    return { from: middle - half, to: middle + half };
  });
}

export function deckRayPose(t: number, { enter, power }: DeckShow): { turn: number; alpha: number } | null {
  'worklet';
  if (!power || t < enter.burstAt || t >= enter.burstAt + power.raysMs) return null;
  const p = phase(t, enter.burstAt, power.raysMs);
  return { turn: p * 0.5, alpha: power.rayAlpha * Math.pow(1 - p, 1.5) };
}
