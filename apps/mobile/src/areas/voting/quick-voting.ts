import type { QuickVotingStore } from '@clube-do-jogo/domain';
import { getPref, setPref } from '@/lib/prefs';
import { box } from '@/ui/overlayStore';

export const localQuickVotingStore: QuickVotingStore = {
  read: (key) => getPref<string | null>(key, null),
  write: (key, value) => setPref(key, value),
};

const session = new Map<string, string>();
export const sessionQuickVotingStore: QuickVotingStore = {
  read: (key) => session.get(key) ?? null,
  write: (key, value) => void session.set(key, value),
};

export const quickDeckOpen = box(false);
