import type { VoteChoice, VoteReason } from '@clube-do-jogo/domain';

export interface DeckState {
  readonly held: string | null;
  readonly outgoing: { readonly gameId: string; readonly choice: VoteChoice } | null;
  readonly wouldPlayLimit: number | null;
  readonly away: boolean;
  readonly resume: string | null;
  readonly entrance: DeckEntrance;
}

export type DeckEntrance = 'waiting' | 'dealing' | 'dealt';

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
  | { type: 'failed'; limit: number | null }
  | { type: 'open'; gameId: string }
  | { type: 'return' }
  | { type: 'shown' }
  | { type: 'dealt' }
  | { type: 'closed' };

export interface DeckStep {
  state: DeckState;
  vote: DeckVote | null;
  askReason: string | null;
  blocked: boolean;
  open: string | null;
}

export const initialDeckState: DeckState = { held: null, outgoing: null, wouldPlayLimit: null, away: false, resume: null, entrance: 'waiting' };

export function deckWouldPlayBlocked(state: DeckState, wouldPlayUsed: number): boolean {
  return state.wouldPlayLimit !== null && wouldPlayUsed >= state.wouldPlayLimit;
}

export function deckOrderPin(state: DeckState): string | null {
  return state.held ?? state.resume;
}

export function deckDealing(state: DeckState): boolean {
  return state.entrance === 'dealing';
}

export function deckBusy(state: DeckState): boolean {
  return state.held !== null || state.outgoing !== null;
}

const still = (state: DeckState): DeckStep => ({ state, vote: null, askReason: null, blocked: false, open: null });

export function deckStep(state: DeckState, event: DeckEvent, topId: string | null, wouldPlayUsed = 0): DeckStep {
  switch (event.type) {
    case 'choose': {
      if (deckBusy(state) || deckDealing(state) || state.away || event.gameId !== topId) return still(state);
      if (event.choice === 'would_not_play') return { ...still({ ...state, held: event.gameId }), askReason: event.gameId };
      if (event.choice === 'would_play' && deckWouldPlayBlocked(state, wouldPlayUsed)) return { ...still(state), blocked: true };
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
      return event.limit === null || event.limit === state.wouldPlayLimit ? still(state) : still({ ...state, wouldPlayLimit: event.limit });
    case 'open':
      if (deckBusy(state) || deckDealing(state) || state.away || event.gameId !== topId) return still(state);
      return { ...still({ ...state, away: true, resume: event.gameId }), open: event.gameId };
    case 'return':
      return state.away ? still({ ...state, away: false }) : still(state);
    case 'shown':
      return state.entrance === 'waiting' ? still({ ...state, entrance: 'dealing' }) : still(state);
    case 'dealt':
      return state.entrance === 'dealing' ? still({ ...state, entrance: 'dealt' }) : still(state);
    case 'closed':
      return state.entrance === 'waiting' ? still(state) : still({ ...state, entrance: 'waiting' });
  }
}
