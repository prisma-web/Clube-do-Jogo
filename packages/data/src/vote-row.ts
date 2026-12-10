import type { VoteChoice, VoteReason } from '@clube-do-jogo/domain';

export interface VoteRowInput {
  clubId: string;
  userId: string;
  gameId: string;
  voteMonth: string;
  choice: VoteChoice;
  reason?: VoteReason | null;
  reasonText?: string | null;
}

export function voteRow(input: VoteRowInput) {
  const negative = input.choice === 'would_not_play';
  return {
    club_id: input.clubId,
    user_id: input.userId,
    game_id: input.gameId,
    vote_month: input.voteMonth,
    choice: input.choice,
    reason: negative ? input.reason || null : null,
    reason_text: negative ? input.reasonText?.trim() || null : null,
  };
}
