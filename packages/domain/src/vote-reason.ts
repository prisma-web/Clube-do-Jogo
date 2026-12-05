import type { VoteReason } from './types';

export interface VoteReasonAnswer {
  reason: VoteReason;
  text: string | null;
}

export const VOTE_REASON_TEXT_MAX = 150;

export function voteReasonNeedsText(reason: VoteReason): boolean {
  return reason === 'other';
}

export function voteReasonAnswer(reason: VoteReason, text: string): VoteReasonAnswer | null {
  if (!voteReasonNeedsText(reason)) return { reason, text: null };
  const trimmed = text.trim();
  return trimmed ? { reason, text: trimmed } : null;
}
