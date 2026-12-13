import { useEffect } from 'react';
import { Image as RNImage, PixelRatio } from 'react-native';
import { Skia, type SkImage, type SkTypefaceFontProvider } from '@shopify/react-native-skia';
import type { RankingItem } from '@clube-do-jogo/domain';
import { imageUrl } from '@/platform/config';
import cardBack from '../../../../assets/cards/quick-card-back.webp';
import cardMark from '../../../../assets/cards/quick-card-mark.webp';
import geist800 from '../../../../assets/fonts/Geist-800.ttf';
import geist900 from '../../../../assets/fonts/Geist-900.ttf';
import { disposeSprite, makeBackSprite, type BackSprite, type CardSprite } from './card-ink';
import { CARD_FONT, cardSprite, paintCardBack, paintCardBase, paintCardOver, type CardFonts } from './card-paint';
import { composeOrder, nextRetry, spriteKey, spritesToEvict } from './capture';
import { CARD_RATIO } from './geometry';

const KEEP = 8;
const COVER_TRIES = 3;
const PAUSE_POLL_MS = 120;
const IDLE_WAIT_MS = 600;
const DISPOSE_AFTER_MS = 3000;
const PIXELS = Math.min(PixelRatio.get(), 2.5);

interface Wanted {
  items: readonly RankingItem[];
  width: number;
}

const sprites = new Map<string, CardSprite>();
const used = new Map<string, number>();
const failures = new Map<string, { tries: number; retryAt: number }>();
const backs = new Map<number, BackSprite>();
const wants = new Map<string, Wanted>();
const listeners = new Set<() => void>();
let gate: () => boolean = () => true;
let fonts: Promise<CardFonts> | null = null;
let chrome: Promise<{ art: SkImage | null; mark: SkImage | null }> | null = null;
let pumping = false;
let clock = 0;

const backKey = (width: number) => Math.round(width * 10);

function assetData(source: number) {
  const uri = RNImage.resolveAssetSource(source)?.uri;
  return uri ? Skia.Data.fromURI(uri) : Promise.reject(new Error('asset'));
}

function loadFonts(): Promise<CardFonts> {
  fonts ??= Promise.all([assetData(geist800), assetData(geist900)])
    .then((all) => {
      const provider: SkTypefaceFontProvider = Skia.TypefaceFontProvider.Make();
      for (const data of all) {
        const face = Skia.Typeface.MakeFreeTypeFaceFromData(data);
        if (face) provider.registerFont(face, CARD_FONT);
      }
      return { provider };
    })
    .catch(() => ({ provider: null }));
  return fonts;
}

function loadChrome() {
  chrome ??= Promise.all([assetData(cardBack), assetData(cardMark)])
    .then(([art, mark]) => ({ art: Skia.Image.MakeImageFromEncoded(art), mark: Skia.Image.MakeImageFromEncoded(mark) }))
    .catch(() => ({ art: null, mark: null }));
  return chrome;
}

function emit() {
  listeners.forEach((listener) => listener());
}

function idle(): Promise<void> {
  return new Promise((resolve) => requestIdleCallback(() => resolve(), { timeout: IDLE_WAIT_MS }));
}

async function open(): Promise<void> {
  while (!gate()) await new Promise((resolve) => setTimeout(resolve, PAUSE_POLL_MS));
  await idle();
  while (!gate()) await new Promise((resolve) => setTimeout(resolve, PAUSE_POLL_MS));
}

function pinned(): Set<string> {
  const keys = new Set<string>();
  for (const want of wants.values()) for (const item of want.items) keys.add(spriteKey(item.game.id, want.width));
  return keys;
}

function evict() {
  const keep = pinned();
  for (const key of spritesToEvict([...sprites.keys()], keep, used, KEEP)) {
    const sprite = sprites.get(key);
    sprites.delete(key);
    used.delete(key);
    if (sprite) setTimeout(() => disposeSprite(sprite), DISPOSE_AFTER_MS);
  }
}

async function loadCover(url: string): Promise<SkImage | null> {
  const data = await Skia.Data.fromURI(url);
  await open();
  const image = Skia.Image.MakeImageFromEncoded(data);
  data.dispose();
  if (!image) throw new Error('cover decode');
  return image;
}

async function compose(item: RankingItem, width: number, key: string) {
  const face = await loadFonts();
  const url = imageUrl(item.game.image_url);
  const failure = failures.get(key);
  let cover: SkImage | null = null;
  if (url && (failure?.tries ?? 0) < COVER_TRIES) cover = await loadCover(url);
  try {
    await open();
    const base = paintCardBase(item, cover, width, PIXELS);
    await open();
    const over = paintCardOver(face, item, cover, width, PIXELS);
    sprites.set(key, cardSprite(item, cover, base, over, width));
    used.set(key, ++clock);
    failures.delete(key);
  } finally {
    cover?.dispose();
  }
}

async function composeBack(width: number) {
  const [face, art] = await Promise.all([loadFonts(), loadChrome()]);
  await open();
  backs.set(backKey(width), makeBackSprite(paintCardBack(face, art.art, art.mark, width, PIXELS), width, width * CARD_RATIO));
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    for (;;) {
      const now = Date.now();
      const widths = [...new Set([...wants.values()].map((want) => want.width).filter((width) => width > 0))];
      const width = widths.find((w) => !backs.has(backKey(w)));
      if (width !== undefined) {
        await composeBack(width).catch(() => undefined);
        emit();
        if (!backs.has(backKey(width))) await new Promise((resolve) => setTimeout(resolve, 2000));
        continue;
      }
      const next = composeOrder([...wants.values()], (item, w) => spriteKey(item.game.id, w), (key) => sprites.has(key), (key) => (failures.get(key)?.retryAt ?? 0) <= now);
      if (!next) {
        const waits = [...failures.values()].map((entry) => entry.retryAt - now).filter((ms) => ms > 0);
        if (waits.length && pinned().size) {
          await new Promise((resolve) => setTimeout(resolve, Math.min(...waits)));
          continue;
        }
        return;
      }
      const key = spriteKey(next.item.game.id, next.width);
      try {
        await compose(next.item, next.width, key);
        evict();
        emit();
      } catch {
        const tries = (failures.get(key)?.tries ?? 0) + 1;
        failures.set(key, { tries, retryAt: Date.now() + nextRetry(tries) });
      }
    }
  } finally {
    pumping = false;
  }
}

export const cardStore = {
  sprite(gameId: string, width: number): CardSprite | null {
    const key = spriteKey(gameId, width);
    const sprite = sprites.get(key) ?? null;
    if (sprite) used.set(key, ++clock);
    return sprite;
  },
  back(width: number): BackSprite | null {
    return backs.get(backKey(width)) ?? null;
  },
  want(client: string, items: readonly RankingItem[], width: number) {
    if (items.length && width > 0) wants.set(client, { items, width });
    else wants.delete(client);
    evict();
    void pump();
  },
  setGate(next: (() => boolean) | null) {
    gate = next ?? (() => true);
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

export function useCardStudio(client: string, items: readonly RankingItem[], width: number) {
  useEffect(() => {
    cardStore.want(client, items, width);
  }, [client, items, width]);
  useEffect(() => () => cardStore.want(client, [], 0), [client]);
}
