import type { DeckOpening, QuickVotingStore } from '@clube-do-jogo/domain';
import { box } from '@/ui/overlayStore';

const session = new Map<string, string>();
export const sessionQuickVotingStore: QuickVotingStore = {
  read: (key) => session.get(key) ?? null,
  write: (key, value) => void session.set(key, value),
};

export const quickDeckOpen = box(false);

let nextOpening: DeckOpening = 'quick';

export function setDeckOpening(opening: DeckOpening) {
  nextOpening = opening;
}

export const deckOpening = () => nextOpening;
