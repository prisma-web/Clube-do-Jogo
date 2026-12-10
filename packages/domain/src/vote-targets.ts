import { shiftMonth } from './dates';
import type { VoteChoice } from './types';
import { privacyForMonth, votesLocked, type VotePrivacy } from './vote-privacy';

export type AddToVoteState = 'open' | 'voted' | 'limit' | 'closed' | 'locked';

export type AddToVoteOutcome = 'added' | 'already' | 'limit' | 'blocked' | 'failed';

export interface AddToVoteTarget {
  clubId: string;
  voteMonth: string | null;
  myChoice: VoteChoice | null;
  wouldPlayUsed: number;
  voteLimit: number | null;
  locked: boolean;
}

export interface AddToVoteTargetInput {
  clubId: string;
  gameId: string;
  activeCycleMonth: string | null;
  privacy: VotePrivacy;
  maxVotesPerMember: unknown;
  myVotes: ReadonlyArray<{ game_id: string; choice: VoteChoice }>;
}

export function voteMonthForCycle(cycleMonth: string | null | undefined): string | null {
  return cycleMonth ? shiftMonth(cycleMonth, 1) : null;
}

export function voteLimitFromCapabilities(value: unknown): number | null {
  const limit = Number(value);
  return Number.isFinite(limit) && limit > 0 ? limit : null;
}

export function addToVoteTarget(input: AddToVoteTargetInput): AddToVoteTarget {
  const voteMonth = voteMonthForCycle(input.activeCycleMonth);
  return {
    clubId: input.clubId,
    voteMonth,
    myChoice: input.myVotes.find((vote) => vote.game_id === input.gameId)?.choice ?? null,
    wouldPlayUsed: input.myVotes.filter((vote) => vote.choice === 'would_play' && vote.game_id !== input.gameId).length,
    voteLimit: voteLimitFromCapabilities(input.maxVotesPerMember),
    locked: voteMonth ? votesLocked(privacyForMonth(input.privacy, voteMonth)) : false,
  };
}

export function addToVoteState(target: AddToVoteTarget): AddToVoteState {
  if (!target.voteMonth) return 'closed';
  if (target.locked) return 'locked';
  if (target.myChoice) return 'voted';
  if (target.voteLimit !== null && target.wouldPlayUsed >= target.voteLimit) return 'limit';
  return 'open';
}

export function canAddToVote(target: AddToVoteTarget): boolean {
  return addToVoteState(target) === 'open';
}

export function knownAddToVoteOutcome(state: AddToVoteState): AddToVoteOutcome | null {
  if (state === 'open') return null;
  if (state === 'voted') return 'already';
  if (state === 'limit') return 'limit';
  return 'blocked';
}

export function addToVoteOutcomeForError(code: string | null | undefined): AddToVoteOutcome {
  if (code === '23505') return 'already';
  if (code === 'vote_limit_reached') return 'limit';
  if (code === 'votes_revealed' || code === 'cycle_closed' || code === '42501') return 'blocked';
  return 'failed';
}

export function initialAddToVoteSelection(
  targets: ReadonlyArray<AddToVoteTarget>,
  currentClubId: string | null | undefined,
): string[] {
  const open = targets.filter(canAddToVote);
  if (open.length === 1) return [open[0].clubId];
  return open.some((target) => target.clubId === currentClubId) ? [currentClubId!] : [];
}
