import { BRAND_BUTTONS, BRAND_SHAPE } from './brand-mark';
import { deckLandAt, DECK_BUILD, DECK_MARK, phase } from './deck-opening';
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

export const DECK_STREAM_SPRITES = BRAND_BUTTONS.length * DECK_BUILD.streamSprites;

export function deckStreamColor(i: number): string {
  const { color } = BRAND_BUTTONS[Math.floor(i / DECK_BUILD.streamSprites)];
  return (i % DECK_BUILD.streamSprites) % 4 === 3 ? mixHex(color, '#ffffff', 0.6) : color;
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

export function placeStreams(xforms: readonly Placed[], t: number, cx: number, cy: number, width: number) {
  'worklet';
  const b = DECK_BUILD;
  const home = BRAND_SHAPE.offset * DECK_MARK.unit * DECK_MARK.buildScale * width;
  for (let i = 0; i < xforms.length; i++) {
    const slot = Math.floor(i / b.streamSprites);
    const j = i % b.streamSprites;
    const landing = deckLandAt(slot);
    const start = j * b.streamStagger + slot * 10 - b.streamLead;
    const end = landing + (j * (b.streamsEnd - landing)) / b.streamSprites;
    const p = phase(t, start, end - start);
    const button = BRAND_BUTTONS[slot];
    const base = Math.atan2(button.y, button.x);
    const swirl = 2.1 + (scatter(j, 0.618) - 0.5) * 0.5;
    const reach = width * (0.5 + 0.3 * scatter(j, 0.57));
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
