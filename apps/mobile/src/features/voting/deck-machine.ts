import type { VoteChoice, VoteReason } from '@clube-do-jogo/domain';

export interface DeckState {
  readonly held: string | null;
  readonly outgoing: { readonly gameId: string; readonly choice: VoteChoice } | null;
  readonly wouldPlayBlocked: boolean;
}

export interface DeckVote {
  gameId: string;
  choice: VoteChoice;
  reason?: VoteReason;
  reasonText?: string;
}

export type DeckEvent =
  | { type: 'choose'; gameId: string; choice: VoteChoice }
  | { type: 'confirmReason'; gameId: string; reason: VoteReason; reasonText?: string }
  | { type: 'dismissReason' }
  | { type: 'gone'; gameId: string }
  | { type: 'failed'; limitReached: boolean };

export interface DeckStep {
  state: DeckState;
  vote: DeckVote | null;
  askReason: string | null;
  blocked: boolean;
}

export const initialDeckState: DeckState = { held: null, outgoing: null, wouldPlayBlocked: false };

export function deckBusy(state: DeckState): boolean {
  return state.held !== null || state.outgoing !== null;
}

const still = (state: DeckState): DeckStep => ({ state, vote: null, askReason: null, blocked: false });

export function deckStep(state: DeckState, event: DeckEvent, topId: string | null): DeckStep {
  switch (event.type) {
    case 'choose': {
      if (deckBusy(state) || event.gameId !== topId) return still(state);
      if (event.choice === 'would_not_play') return { ...still({ ...state, held: event.gameId }), askReason: event.gameId };
      if (event.choice === 'would_play' && state.wouldPlayBlocked) return { ...still(state), blocked: true };
      return { ...still({ ...state, outgoing: { gameId: event.gameId, choice: event.choice } }), vote: { gameId: event.gameId, choice: event.choice } };
    }
    case 'confirmReason': {
      if (state.held !== event.gameId || state.outgoing) return still(state);
      const vote: DeckVote = { gameId: event.gameId, choice: 'would_not_play', reason: event.reason };
      if (event.reasonText) vote.reasonText = event.reasonText;
      return { ...still({ ...state, held: null, outgoing: { gameId: event.gameId, choice: 'would_not_play' } }), vote };
    }
    case 'dismissReason':
      return state.held === null ? still(state) : still({ ...state, held: null });
    case 'gone':
      return state.outgoing?.gameId === event.gameId ? still({ ...state, outgoing: null }) : still(state);
    case 'failed':
      return event.limitReached && !state.wouldPlayBlocked ? still({ ...state, wouldPlayBlocked: true }) : still(state);
  }
}
