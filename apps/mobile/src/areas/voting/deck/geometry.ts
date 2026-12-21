import { DECK_STYLE } from './style';

export const CARD_RATIO = 88 / 63;
export const CARD_ROOM = 32;

export function cardRadius(width: number): number {
  'worklet';
  return width * DECK_STYLE.frame.radius;
}

export const cardEdge = (width: number) => Math.round(width * DECK_STYLE.frame.width);

export function deckCardWidth(viewport: { width: number; height: number }): number {
  return Math.max(0, Math.min(viewport.width - 56, 360, (viewport.height - 236) * (63 / 88)));
}
