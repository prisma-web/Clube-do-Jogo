import type { RatingCriterion } from './types';

export const retrospectiveRatingCriteria: readonly RatingCriterion[] = ['graphics', 'gameplay', 'story', 'music', 'fun'];

export function topReactionOf(reactions: readonly { emoji: string }[]): { emoji: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const reaction of reactions) counts.set(reaction.emoji, (counts.get(reaction.emoji) ?? 0) + 1);
  let top: { emoji: string; count: number } | null = null;
  for (const [emoji, count] of counts) {
    if (!top || count > top.count || (count === top.count && emoji < top.emoji)) top = { emoji, count };
  }
  return top;
}
