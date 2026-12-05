export type VotePrivacyState = 'open' | 'hidden' | 'revealed';

export interface VotePrivacy {
  secret: boolean;
  state: VotePrivacyState;
  cycleId: string | null;
  voteMonth: string | null;
}

export const OPEN_VOTE_PRIVACY: VotePrivacy = { secret: false, state: 'open', cycleId: null, voteMonth: null };

const STATES: readonly VotePrivacyState[] = ['open', 'hidden', 'revealed'];

export function parseVotePrivacy(value: unknown): VotePrivacy {
  if (!value || typeof value !== 'object') return OPEN_VOTE_PRIVACY;
  const record = value as Record<string, unknown>;
  const state = STATES.includes(record.state as VotePrivacyState) ? (record.state as VotePrivacyState) : 'open';
  return {
    secret: record.secret === true,
    state,
    cycleId: typeof record.cycle_id === 'string' ? record.cycle_id : null,
    voteMonth: typeof record.vote_month === 'string' ? record.vote_month : null,
  };
}

export function votesHidden(privacy: Pick<VotePrivacy, 'state'> | null | undefined): boolean {
  return privacy?.state === 'hidden';
}

export function votesLocked(privacy: Pick<VotePrivacy, 'state'> | null | undefined): boolean {
  return privacy?.state === 'revealed';
}

export function privacyForMonth(privacy: VotePrivacy, voteMonth: string): VotePrivacy {
  return privacy.voteMonth === voteMonth ? privacy : { ...privacy, state: 'open' };
}
