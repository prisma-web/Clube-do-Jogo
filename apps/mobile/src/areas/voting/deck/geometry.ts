export const CARD_RATIO = 88 / 63;
export const CARD_EDGE = 1.5;
export const CARD_ROOM = 32;

export const cardRadius = (width: number) => width * 0.046;

export function deckCardWidth(viewport: { width: number; height: number }): number {
  return Math.max(0, Math.min(viewport.width - 56, 360, (viewport.height - 236) * (63 / 88)));
}
