import { voteChoiceLabels } from './labels';
import { SWIPE_X } from './quick-voting';
import type { VoteChoice } from './types';

export const DECK_TAG = {
  popMs: 420,
  flashMs: 90,
  shineMs: 300,
  shineWidth: 4,
  ink: '#0a0912',
  centre: 0.44,
  width: 0.75,
  maxUnit: 5 / 220,
  slide: 5,
  formMs: 0.14,
  lightRows: 3,
  margin: 32,
  maxShift: 0.3,
} as const;

export const DECK_TAG_COLORS: Record<VoteChoice, { light: string; tone: string; drop: string; glow: string }> = {
  would_play: { light: '#c4ffd4', tone: '#30d158', drop: '#0b6e30', glow: '#30d158' },
  would_not_play: { light: '#ffd0c8', tone: '#ff453a', drop: '#96140d', glow: '#ff453a' },
  neutral: { light: '#ffffff', tone: '#b9bdd0', drop: '#5d6178', glow: '#e4e6f0' },
};

const GLYPHS: Record<string, string> = {
  A: '386cc6c6fec6c6',
  E: 'fec0c0fcc0c0fe',
  G: '3e60c0cec6663e',
  I: '7e18181818187e',
  J: '0606060606c67c',
  N: 'c6e6f6decec6c6',
  O: '7cc6c6c6c6c67c',
  R: 'fcc6c6cef8dcce',
  T: '7e181818181818',
  U: 'c6c6c6c6c6c67c',
};
const TILDE = ['.###..#', '#..###.'];
const GLYPH_ROWS = 7;
const CELL = 8;
const HAT = 4;

export interface DeckTagPixel {
  x: number;
  y: number;
  light: boolean;
  along: number;
  at: number;
}

export interface DeckTagArt {
  choice: VoteChoice;
  columns: number;
  rows: number;
  unit: number;
  pixels: readonly DeckTagPixel[];
}

const scatter = (x: number, y: number) => {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

export function deckTagGlyphs(word: string): { letter: string; tilde: boolean }[] {
  return [...word.normalize('NFD').toUpperCase()].reduce<{ letter: string; tilde: boolean }[]>((letters, mark) => {
    if (mark === '̃' && letters.length) letters[letters.length - 1].tilde = true;
    else if (GLYPHS[mark]) letters.push({ letter: mark, tilde: false });
    else throw new Error(`No pixel glyph for "${mark}" in "${word}"`);
    return letters;
  }, []);
}

export function deckTagArt(choice: VoteChoice): DeckTagArt {
  const glyphs = deckTagGlyphs(voteChoiceLabels[choice]);
  const hat = glyphs.some((glyph) => glyph.tilde) ? HAT : 0;
  const columns = glyphs.length * CELL - 1;
  const rows = GLYPH_ROWS + hat;
  const spots: { x: number; y: number; light: boolean }[] = [];
  glyphs.forEach(({ letter, tilde }, index) => {
    for (let row = 0; row < GLYPH_ROWS; row++) {
      const bits = parseInt(GLYPHS[letter].slice(row * 2, row * 2 + 2), 16);
      for (let column = 0; column < CELL; column++) if ((bits >> (CELL - 1 - column)) & 1) spots.push({ x: index * CELL + column, y: row + hat, light: row < DECK_TAG.lightRows });
    }
    if (tilde) TILDE.forEach((line, row) => [...line].forEach((dot, column) => dot === '#' && spots.push({ x: index * CELL + column, y: row, light: true })));
  });
  const pixels = spots.map(({ x, y, light }) => {
    const along = choice === 'neutral' ? rows - 1 - y : choice === 'would_not_play' ? columns - 1 - x : x;
    const share = choice === 'neutral' ? along / (rows - 1) : along / (columns - 1);
    return { x, y, light, along, at: (0.08 + 0.31 * share + 0.4 * scatter(x, y)) * 0.86 };
  });
  return { choice, columns, rows, unit: Math.min(DECK_TAG.width / columns, DECK_TAG.maxUnit), pixels };
}

export function deckTagPixel(pixel: DeckTagPixel, choice: VoteChoice, lean: number, still: boolean): { shown: boolean; dx: number; dy: number } {
  'worklet';
  if (still) return { shown: lean > 0, dx: 0, dy: 0 };
  const formed = Math.max(0, Math.min(1, (lean - pixel.at) / DECK_TAG.formMs));
  if (formed <= 0) return { shown: false, dx: 0, dy: 0 };
  const away = Math.round((1 - formed) * DECK_TAG.slide);
  if (choice === 'neutral') return { shown: true, dx: 0, dy: away };
  return { shown: true, dx: choice === 'would_play' ? away : 0 - away, dy: 0 };
}

export function deckTagFormed(art: DeckTagArt, lean: number): boolean {
  'worklet';
  for (const pixel of art.pixels) if (lean < pixel.at + DECK_TAG.formMs) return false;
  return true;
}

export function deckTagGlint(sinceArm: number): number | null {
  'worklet';
  const { flashMs, shineMs } = DECK_TAG;
  if (sinceArm < 0 || sinceArm >= flashMs + shineMs) return null;
  return sinceArm < flashMs ? Infinity : (sinceArm - flashMs) / shineMs;
}

export function deckTagLit(art: DeckTagArt, pixel: DeckTagPixel, glint: number | null): boolean {
  'worklet';
  if (glint === null) return false;
  if (glint === Infinity) return true;
  const sweep = Math.floor(glint * (art.columns + art.rows + DECK_TAG.shineWidth * 2));
  const place = pixel.along + pixel.y - sweep;
  return place <= 0 && place > -DECK_TAG.shineWidth;
}

export function deckTagHalf(art: DeckTagArt): number {
  return (art.columns / 2 + 1) * art.unit;
}

export function deckTagShift(choice: VoteChoice, dx: number, half: number, place: { centre: number; screen: number; card: number }): number {
  'worklet';
  if (choice === 'neutral') return 0;
  const reach = place.card * DECK_TAG.maxShift;
  if (choice === 'would_play') return 0 - Math.min(reach, Math.max(0, place.centre + dx + half - (place.screen - DECK_TAG.margin)));
  return Math.min(reach, Math.max(0, DECK_TAG.margin - (place.centre + dx - half)));
}

export const DECK_GLOW = {
  stops: [0, 0.16, 0.42, 0.7, 1],
  alphas: [1, 0.69, 0.33, 0.09, 0],
  side: { y: 0.42, rx: 0.42, ry: 0.74 },
  bottom: { rx: 1, ry: 0.3 },
  rise: 0.7,
  decided: 0.24,
  leave: 0.6,
} as const;

export function deckEdgeGlow(lean: number): number {
  'worklet';
  if (lean <= 0) return 0;
  return DECK_GLOW.rise * lean * lean + (lean >= 1 ? DECK_GLOW.decided : 0);
}

export function deckGlowLeaving(dx: number, dy: number, screenWidth: number): number {
  'worklet';
  const travel = Math.max(Math.abs(dx), dy);
  return 1 - Math.max(0, Math.min(1, (travel - SWIPE_X) / (screenWidth * DECK_GLOW.leave)));
}

export function deckGlowSpot(choice: VoteChoice, width: number, height: number): { x: number; y: number; rx: number; ry: number } {
  if (choice === 'neutral') return { x: width / 2, y: height, rx: width * DECK_GLOW.bottom.rx, ry: height * DECK_GLOW.bottom.ry };
  return { x: choice === 'would_play' ? width : 0, y: height * DECK_GLOW.side.y, rx: width * DECK_GLOW.side.rx, ry: height * DECK_GLOW.side.ry };
}
