import type { RankingItem } from './types';

export const REVEAL_PACK_PROTOTYPE: boolean = false;
export const REVEAL_PACK = { cards: 5, dealMs: 140, flipMs: 420, glowMs: 360 } as const;

export interface RevealCard {
  id: string;
  title: string;
  image: string | null;
  points: number;
  glows: boolean;
}

export function revealCards(ranking: readonly Pick<RankingItem, 'game' | 'totalPoints' | 'myChoice'>[], limit: number = REVEAL_PACK.cards): RevealCard[] {
  const sorted = [...ranking].sort((a, b) => b.totalPoints - a.totalPoints).slice(0, limit);
  const best = sorted[0]?.totalPoints ?? 0;
  return sorted.reverse().map((item) => ({
    id: item.game.id,
    title: item.game.title,
    image: item.game.image_url ?? null,
    points: item.totalPoints,
    glows: best > 0 && item.totalPoints === best && item.myChoice === 'would_play',
  }));
}

export const revealDuration = (cards: number) => Math.max(0, cards - 1) * REVEAL_PACK.dealMs + REVEAL_PACK.flipMs;

export function revealFlip(elapsed: number, index: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (elapsed - index * REVEAL_PACK.dealMs) / REVEAL_PACK.flipMs));
}
