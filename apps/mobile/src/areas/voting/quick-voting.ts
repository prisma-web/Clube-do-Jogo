import { useSyncExternalStore } from 'react';
import { Image, type ImageRef } from 'expo-image';
import { quickCardLayout, quickDeckEntranceArt, type QuickCardLayout, type QuickVotingStore, type RankingItem } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import { getPref, setPref } from '@/lib/prefs';
import { box } from '@/ui/overlayStore';
import cardBack from '../../../assets/cards/quick-card-back.webp';
import cardMark from '../../../assets/cards/quick-card-mark.webp';

export const localQuickVotingStore: QuickVotingStore = {
  read: (key) => getPref<string | null>(key, null),
  write: (key, value) => setPref(key, value),
};

const session = new Map<string, string>();
export const sessionQuickVotingStore: QuickVotingStore = {
  read: (key) => session.get(key) ?? null,
  write: (key, value) => void session.set(key, value),
};

export interface CoverArt {
  ratio: number;
  ref: ImageRef;
}

const covers = new Map<string, CoverArt | null>();
const loading = new Map<string, Promise<void>>();
const coverVersion = box(0);

export function cardCover(item: RankingItem): string | null {
  return imageUrl(item.game.image_url);
}

export function measureCover(url: string | null): Promise<void> {
  if (!url || covers.has(url)) return Promise.resolve();
  const known = loading.get(url);
  if (known) return known;
  const done = Image.loadAsync(url)
    .then((ref) => void covers.set(url, ref.width > 0 && ref.height > 0 ? { ratio: ref.width / ref.height, ref } : null))
    .catch(() => void covers.set(url, null))
    .finally(() => {
      loading.delete(url);
      coverVersion.set(coverVersion.get() + 1);
    });
  loading.set(url, done);
  return done;
}

export function coverKnown(item: RankingItem): boolean {
  const url = cardCover(item);
  return !url || covers.has(url);
}

export interface CardArt {
  cover: ImageRef | null;
  ratio: number | null;
  layout: QuickCardLayout;
}

export function cardArt(item: RankingItem, frozen?: QuickCardLayout): CardArt {
  const url = cardCover(item);
  const art = url ? covers.get(url) : null;
  return { cover: art?.ref ?? null, ratio: art?.ratio ?? null, layout: frozen ?? (art ? quickCardLayout(art.ratio) : 'full') };
}

export function useCoverVersion(): number {
  return useSyncExternalStore(coverVersion.subscribe, coverVersion.get, coverVersion.get);
}

let chrome: Promise<unknown> | null = null;

export function preloadDeckChrome(): Promise<unknown> {
  chrome ??= Promise.all([Image.loadAsync(cardBack), Image.loadAsync(cardMark)]).catch(() => undefined);
  return chrome;
}

export function warmQuickDeck(cards: readonly RankingItem[]): Promise<unknown> {
  return Promise.all([preloadDeckChrome(), ...quickDeckEntranceArt(cards).map((item) => measureCover(cardCover(item)))]);
}

export const deckPreparing = box(false);

export function useDeckPreparing(): boolean {
  return useSyncExternalStore(deckPreparing.subscribe, deckPreparing.get, deckPreparing.get);
}

export const QUICK_DECK_BACK = cardBack;
export const QUICK_DECK_MARK = cardMark;
