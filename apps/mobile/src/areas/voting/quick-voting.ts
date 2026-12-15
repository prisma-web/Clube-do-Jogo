import type { QuickVotingStore } from '@clube-do-jogo/domain';
import { box } from '@/ui/overlayStore';

const session = new Map<string, string>();
export const sessionQuickVotingStore: QuickVotingStore = {
  read: (key) => session.get(key) ?? null,
  write: (key, value) => void session.set(key, value),
};

export const quickDeckOpen = box(false);
