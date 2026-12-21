import { easeOutCubic } from './brand-motion';
import { phase } from './deck-opening';
import type { VoteChoice } from './types';

const DESIGN_WIDTH = 186;
const at = (px: number) => px / DESIGN_WIDTH;

export const DECK_TAG = {
  popMs: 420,
  ink: '#0c0b13',
  calm: '#e4e6f0',
  wash: '#8b8d99',
  washAlpha: 0.95,
  light: 0.4,
  weight: 900,
  size: at(41),
  spacing: -0.02,
  outline: at(7),
  drop: at(4),
  centre: 0.44,
  skew: 9,
  edgeAlpha: 0.6,
  edgeReach: 0.6,
  rayAlpha: 0.85,
  lineWidth: at(150),
  lineHeight: at(4),
  lineEdge: at(3),
  lineGap: at(27),
} as const;

export interface DeckTagRay {
  readonly points: readonly (readonly [number, number])[];
  readonly light: boolean;
}

export const DECK_TAG_RAYS: readonly DeckTagRay[] = Array.from({ length: 22 }, (_, i) => {
  const angle = ((i + ((i * 0.57) % 1)) / 22) * Math.PI * 2;
  const inner = at(52 + ((i * 0.75) % 1) * 26);
  const outer = at(230);
  const spike = (turn: number): [number, number] => [Math.cos(angle + turn) * outer, Math.sin(angle + turn) * outer];
  return { points: [[Math.cos(angle) * inner, Math.sin(angle) * inner * 0.8], spike(-0.045), spike(0.045)], light: i % 3 === 0 };
});

export function deckTagScale(choice: VoteChoice, letters: number): number {
  if (choice === 'neutral') return 0.8;
  return letters <= 3 ? 1.2 : 0.62;
}

export function deckTagSkew(choice: VoteChoice): number {
  if (choice === 'neutral') return 0;
  return choice === 'would_play' ? -DECK_TAG.skew : DECK_TAG.skew;
}

export function deckTagShift(choice: VoteChoice, lean: number): number {
  'worklet';
  if (choice === 'neutral') return 0;
  return (choice === 'would_play' ? -0.155 : 0.155) * lean;
}

export interface DeckTagLetter {
  x: number;
  y: number;
  scale: number;
  alpha: number;
}

export function deckTagLetter(choice: VoteChoice, index: number, letters: number, lean: number, still: boolean): DeckTagLetter {
  'worklet';
  if (still) return { x: 0, y: 0, scale: 1, alpha: lean };
  if (choice === 'neutral') return { x: ((index - (letters - 1) / 2) * (easeOutCubic(lean) * 9 - 7)) / DESIGN_WIDTH, y: 0, scale: 1, alpha: phase(lean, 0.15, 0.6) };
  const order = choice === 'would_not_play' ? letters - 1 - index : index;
  const landed = phase(lean, (order / letters) * 0.62, 0.38);
  const away = 1 - easeOutCubic(landed);
  return { x: 0, y: (-26 * away) / DESIGN_WIDTH, scale: 1 + 1.5 * away, alpha: landed > 0 ? 1 : 0 };
}

export function deckTagRays(lean: number, still: boolean): { alpha: number; scale: number } {
  'worklet';
  return { alpha: DECK_TAG.rayAlpha * lean, scale: still ? 1 : 1.35 - 0.35 * lean };
}

export function deckTagLine(lean: number, still: boolean): { alpha: number; scale: number } {
  'worklet';
  return still ? { alpha: lean, scale: 1 } : { alpha: lean > 0 ? 1 : 0, scale: easeOutCubic(lean) };
}

export const DECK_TAG_POP = { letter: 0.16, rays: 0.12 } as const;
