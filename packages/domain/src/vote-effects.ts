import { optimisticRanking, rankingLeaderId, type OptimisticVote } from './ranking';
import type { RankingFormula, RankingItem, VoteChoice, VoteParticipant } from './types';

export type VoteSideEffect =
  | { kind: 'ranking-leader'; clubId: string; voteMonth: string; previousLeaderId: string | null; leaderId: string | null }
  | { kind: 'voting-threshold'; clubId: string; voteMonth: string; gameId: string };

export interface VoteRankingChange {
  previous: readonly RankingItem[];
  next: readonly RankingItem[];
  hidden: boolean;
}

export interface VoteEffectsInput {
  previousChoice: VoteChoice | null;
  ranking?: VoteRankingChange;
}

export function rankedVoteEffects(
  previous: readonly RankingItem[],
  vote: OptimisticVote,
  me: VoteParticipant,
  formula: RankingFormula,
  hidden: boolean,
): VoteEffectsInput {
  const next = optimisticRanking(previous, vote, me, formula, { keepEmpty: hidden });
  const previousChoice = previous.find(item => item.game.id === vote.gameId)?.myChoice ?? null;
  return { previousChoice, ranking: { previous, next, hidden } };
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
    const previousLeaderId = rankingLeaderId(input.ranking.previous);
    const leaderId = rankingLeaderId(input.ranking.next);
    if (previousLeaderId !== leaderId) effects.push({ kind: 'ranking-leader', clubId, voteMonth, previousLeaderId, leaderId });
  }
  if (input.choice && !input.previousChoice) effects.push({ kind: 'voting-threshold', clubId, voteMonth, gameId });
  return effects;
}
