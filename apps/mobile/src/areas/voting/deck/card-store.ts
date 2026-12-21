import { useEffect } from 'react';
import { Image as RNImage, PixelRatio } from 'react-native';
import { Skia, type SkData, type SkImage, type SkTypefaceFontProvider } from '@shopify/react-native-skia';
import type { RankingItem } from '@clube-do-jogo/domain';
import { dataUrlBytes } from '@/components/image-encode';
import { imageUrl } from '@/platform/config';
import { useColor, useThemeId } from '@/theme';
import cardBack from '../../../../assets/cards/quick-card-back.webp';
import cardBubble from '../../../../assets/cards/quick-card-bubble.webp';
import cardButtons from '../../../../assets/cards/quick-card-buttons.webp';
import cardMark from '../../../../assets/cards/quick-card-mark.webp';
import geist800 from '../../../../assets/fonts/Geist-800.ttf';
import geist900 from '../../../../assets/fonts/Geist-900.ttf';
import { disposeSprite, makeBackSprite, makeMarkSprite, type MarkSprite, type BackSprite, type CardSprite } from './card-ink';
import { CARD_FONT, cardSprite, paintCardBack, paintCardBase, paintCardOver, type CardFonts } from './card-paint';
import type { FrameLook } from './frame-paint';
import { composeOrder, nextRetry, spriteKey, spritesToEvict, within } from './capture';
import { CARD_RATIO } from './geometry';

const KEEP = 8;
const COVER_TRIES = 3;
const COVER_WAIT_MS = 700;
const COVER_GIVE_UP_MS = 15_000;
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
const coverless = new Set<string>();
const fetches = new Map<string, { data: Promise<SkData>; since: number }>();
const listeners = new Set<() => void>();
let gate: () => boolean = () => true;
let fonts: Promise<CardFonts> | null = null;
let chrome: Promise<{ art: SkImage | null; mark: SkImage | null; live: MarkSprite | null }> | null = null;
let look: FrameLook = { theme: 'original', accent: '#f5f5f7' };
let pumping = false;
let wake: (() => void) | null = null;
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
      const faces = all.map((data) => Skia.Typeface.MakeFreeTypeFaceFromData(data));
      for (const face of faces) if (face) provider.registerFont(face, CARD_FONT);
      return { provider, black: faces[1] };
    })
    .catch(() => ({ provider: null, black: null }));
  return fonts;
}

function loadChrome() {
  chrome ??= Promise.all([cardBack, cardMark, cardBubble, cardButtons].map(async (asset) => Skia.Image.MakeImageFromEncoded(await assetData(asset))))
    .then(([art, mark, bubble, buttons]) => ({ art, mark, live: bubble && buttons ? makeMarkSprite({ bubble, buttons }) : null }))
    .catch(() => ({ art: null, mark: null, live: null }));
  return chrome;
}

function emit() {
  listeners.forEach((listener) => listener());
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      if (wake === done) wake = null;
      resolve();
    };
    const timer = setTimeout(done, ms);
    wake = done;
  });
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

function retire(sprite: CardSprite | undefined) {
  if (sprite) setTimeout(() => disposeSprite(sprite), DISPOSE_AFTER_MS);
}

function evict(): boolean {
  const keep = pinned();
  const gone = spritesToEvict([...sprites.keys()], keep, used, KEEP);
  for (const key of gone) {
    retire(sprites.get(key));
    sprites.delete(key);
    used.delete(key);
    coverless.delete(key);
  }
  return gone.length > 0;
}

async function downloadCover(url: string): Promise<SkData> {
  const stored = dataUrlBytes(url);
  if (stored) return Skia.Data.fromBytes(stored);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), COVER_GIVE_UP_MS);
  try {
    const response = await fetch(url, { signal: abort.signal });
    if (!response.ok) throw new Error('cover');
    return Skia.Data.fromBytes(new Uint8Array(await response.arrayBuffer()));
  } finally {
    clearTimeout(timer);
  }
}

function fetchCover(url: string) {
  let request = fetches.get(url);
  if (!request) {
    request = { data: downloadCover(url), since: Date.now() };
    request.data.catch(() => undefined);
    fetches.set(url, request);
  }
  return request;
}

async function loadCover(url: string, late: (arrived: boolean) => void): Promise<SkImage | null> {
  const request = fetchCover(url);
  let data: SkData | null;
  try {
    data = await within(request.data, request.since + COVER_WAIT_MS - Date.now());
  } catch (error) {
    fetches.delete(url);
    throw error;
  }
  if (!data) {
    request.data.then(
      () => late(true),
      () => {
        fetches.delete(url);
        late(false);
      },
    );
    return null;
  }
  fetches.delete(url);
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
  let tries = failure?.tries ?? 0;
  let cover: SkImage | null = null;
  let waiting = false;
  if (url && (tries < COVER_TRIES || sprites.has(key))) {
    const late = (arrived: boolean) => {
      failures.set(key, arrived ? { tries, retryAt: 0 } : { tries: tries + 1, retryAt: Date.now() + nextRetry(tries + 1) });
      wake?.();
      void pump();
    };
    try {
      cover = await loadCover(url, late);
      waiting = !cover;
    } catch {
      tries += 1;
    }
  }
  const again = () => (waiting ? Number.POSITIVE_INFINITY : Date.now() + nextRetry(tries));
  if (url && !cover && coverless.has(key) && sprites.has(key)) {
    failures.set(key, { tries, retryAt: again() });
    return;
  }
  try {
    await open();
    const painted = look;
    const base = paintCardBase(item, cover, width, PIXELS, painted);
    await open();
    const over = paintCardOver(face, item, cover, width, PIXELS, painted);
    if (painted !== look) {
      base.dispose();
      over.dispose();
      return;
    }
    retire(sprites.get(key));
    sprites.set(key, cardSprite(item, cover, base, over, width));
    used.set(key, ++clock);
    if (url && !cover) {
      coverless.add(key);
      failures.set(key, { tries, retryAt: again() });
    } else {
      coverless.delete(key);
      failures.delete(key);
    }
  } finally {
    cover?.dispose();
  }
}

async function composeBack(width: number) {
  const [face, art] = await Promise.all([loadFonts(), loadChrome()]);
  await open();
  backs.set(backKey(width), makeBackSprite(paintCardBack(face, art.art, art.mark, width, PIXELS, look), width, width * CARD_RATIO, art.live));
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
        if (!backs.has(backKey(width))) await sleep(2000);
        continue;
      }
      const due = (key: string) => (failures.get(key)?.retryAt ?? 0) <= now;
      const next = composeOrder([...wants.values()], (item, w) => spriteKey(item.game.id, w), (key) => sprites.has(key) && !(coverless.has(key) && due(key)), due);
      if (!next) {
        const waits = [...failures.values()].map((entry) => entry.retryAt - now).filter((ms) => ms > 0 && Number.isFinite(ms));
        if (waits.length && pinned().size) {
          await sleep(Math.min(...waits));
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
  typeface: () => loadFonts().then((face) => face.black),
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
    for (const item of width > 0 ? items : []) {
      const key = spriteKey(item.game.id, width);
      const url = imageUrl(item.game.image_url);
      if (url && !sprites.has(key) && !failures.has(key)) fetchCover(url);
    }
    if (evict()) emit();
    wake?.();
    void pump();
  },
  setLook(next: FrameLook) {
    if (next.theme === look.theme && next.accent === look.accent) return;
    look = next;
    for (const sprite of sprites.values()) retire(sprite);
    sprites.clear();
    used.clear();
    coverless.clear();
    for (const back of backs.values()) setTimeout(() => back.image.dispose(), DISPOSE_AFTER_MS);
    backs.clear();
    emit();
    wake?.();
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

export function useCardLook() {
  const theme = useThemeId();
  const accent = useColor('accent');
  useEffect(() => {
    cardStore.setLook({ theme, accent });
  }, [accent, theme]);
  return accent;
}

export function useCardStudio(client: string, items: readonly RankingItem[], width: number) {
  useCardLook();
  useEffect(() => {
    cardStore.want(client, items, width);
  }, [client, items, width]);
  useEffect(() => () => cardStore.want(client, [], 0), [client]);
}
