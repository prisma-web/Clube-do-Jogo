import { compareRankingItems, rankingScore } from './ranking';
import type { RankingFormula, RankingItem, VoteChoice } from './types';

export interface VoteOutcome {
  gameId: string;
  voteMonth: string;
  privacy: 'open' | 'hidden' | 'revealed';
  myChoice: VoteChoice | null;
  counts: Record<VoteChoice, number> | null;
  leaderId: string | null;
}

const choices = new Set<string>(['would_play', 'neutral', 'would_not_play']);
const privacies = new Set<string>(['open', 'hidden', 'revealed']);

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

export function parseVoteOutcome(value: unknown): VoteOutcome | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.game_id !== 'string' || typeof raw.vote_month !== 'string' || !privacies.has(String(raw.privacy))) return null;
  const myChoice = typeof raw.my_choice === 'string' && choices.has(raw.my_choice) ? (raw.my_choice as VoteChoice) : null;
  let counts: VoteOutcome['counts'] = null;
  if (raw.counts && typeof raw.counts === 'object') {
    const c = raw.counts as Record<string, unknown>;
    const yes = count(c.would_play);
    const neutral = count(c.neutral);
    const no = count(c.would_not_play);
    if (yes !== null && neutral !== null && no !== null) counts = { would_play: yes, neutral, would_not_play: no };
  }
  return {
    gameId: raw.game_id,
    voteMonth: raw.vote_month,
    privacy: raw.privacy as VoteOutcome['privacy'],
    myChoice,
    counts,
    leaderId: typeof raw.leader_id === 'string' ? raw.leader_id : null,
  };
}

export function applyVoteOutcome(items: readonly RankingItem[], outcome: VoteOutcome, formula: RankingFormula): RankingItem[] {
  const counts = outcome.counts;
  if (!counts) return [...items];
  const current = items.find(item => item.game.id === outcome.gameId);
  if (!current) return [...items];
  const same = (Object.keys(counts) as VoteChoice[]).every(choice => current.choiceCounts[choice] === counts[choice]);
  if (same) return [...items];
  return items
    .map(item => item.game.id !== outcome.gameId ? item : {
      ...item,
      choiceCounts: { ...counts },
      votesCount: counts.would_play + counts.neutral + counts.would_not_play,
      totalPoints: rankingScore(formula, item.game, counts, item.completedCount),
      legacyTotalPoints: rankingScore('legacy', item.game, counts, item.completedCount),
    })
    .sort(compareRankingItems);
}
