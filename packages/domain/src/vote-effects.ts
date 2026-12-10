import { rankingLeaderId } from './ranking';
import type { RankingItem, VoteChoice } from './types';

export type VoteSideEffect =
  | { kind: 'ranking-leader'; clubId: string; voteMonth: string; previousLeaderId: string | null; leaderId: string | null }
  | { kind: 'voting-threshold'; clubId: string; voteMonth: string; gameId: string };

export interface VoteRankingChange {
  previous: readonly RankingItem[];
  next: readonly RankingItem[];
  hidden: boolean;
}

export interface VoteSideEffectInput {
  clubId: string;
  voteMonth: string;
  gameId: string;
  choice: VoteChoice | null;
  previousChoice: VoteChoice | null;
  ranking?: VoteRankingChange;
}

export function voteSideEffects(input: VoteSideEffectInput): VoteSideEffect[] {
  const effects: VoteSideEffect[] = [];
  const { clubId, voteMonth, gameId } = input;
  if (input.ranking && !input.ranking.hidden) {
    effects.push({
      kind: 'ranking-leader',
      clubId,
      voteMonth,
      previousLeaderId: rankingLeaderId(input.ranking.previous),
      leaderId: rankingLeaderId(input.ranking.next),
    });
  }
  if (input.choice && !input.previousChoice) effects.push({ kind: 'voting-threshold', clubId, voteMonth, gameId });
  return effects;
}
