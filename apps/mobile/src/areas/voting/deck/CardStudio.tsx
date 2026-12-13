import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { AlphaType, Canvas, ColorType, Picture, processTransform, Skia, type SkImage } from '@shopify/react-native-skia';
import { File } from 'expo-file-system';
import { useAnimatedReaction, useScrollOffset, useSharedValue } from 'react-native-reanimated';
import { captureRef } from 'react-native-view-shot';
import type { RankingItem } from '@clube-do-jogo/domain';
import { box } from '@/ui/overlayStore';
import { useScreenScroll } from '@/ui/screen';
import { cardArt, cardCover, coverKnown, measureCover, useCoverVersion } from '../quick-voting';
import { cardInk, drawCard, drawImageCard, makeSprite, type CardSprite } from './card-ink';
import { nextToCapture, parseRawHeader, RAW_HEADER_MAX, spriteKey } from './capture';
import { CardBack } from './CardBack';
import { CardBase, CardOver } from './CardFace';
import { CARD_RATIO, CARD_ROOM } from './geometry';

const KEEP = 8;
const ATTEMPTS = 3;
const SETTLE_FRAMES = 3;
const IDLE_WAIT_MS = 1500;
const SCROLL_REST_MS = 400;

const sprites = box<ReadonlyMap<string, CardSprite | null>>(new Map());
const backs = box<ReadonlyMap<number, SkImage | null>>(new Map());
const attempts = box<ReadonlyMap<string, number>>(new Map());
const taken = new Set<string>();
const backSlot = (width: number) => Math.round(width * 10);

export function useSprites(): ReadonlyMap<string, CardSprite | null> {
  return sprites.useValue();
}

export function useBackImage(width: number): SkImage | null {
  return backs.useValue().get(backSlot(width)) ?? null;
}

function keepSprite(key: string, sprite: CardSprite | null) {
  const next = new Map(sprites.get());
  next.delete(key);
  next.set(key, sprite);
  while (next.size > KEEP) next.delete(next.keys().next().value as string);
  sprites.set(next);
}

async function grab(ref: RefObject<ComponentRef<typeof View> | null>, rest: () => Promise<void>): Promise<SkImage | null> {
  await rest();
  const file = new File(await captureRef(ref, { format: 'raw', result: 'tmpfile' }));
  try {
    const handle = file.open();
    try {
      const head = parseRawHeader(handle.readBytesSync(RAW_HEADER_MAX));
      if (!head) return null;
      const size = head.width * head.height * 4;
      handle.offset = head.offset;
      const pixels = await handle.readBytes(size);
      if (pixels.length !== size) return null;
      const exact = pixels.byteOffset === 0 && pixels.buffer.byteLength === size ? pixels : pixels.slice();
      return Skia.Image.MakeImage({ width: head.width, height: head.height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Premul }, Skia.Data.fromBytes(exact), head.width * 4);
    } finally {
      handle.close();
    }
  } finally {
    file.delete();
  }
}

function idle(): Promise<void> {
  return new Promise((resolve) => requestIdleCallback(() => resolve(), { timeout: IDLE_WAIT_MS }));
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function useScrollRest(): () => Promise<void> {
  const offset = useScrollOffset(useScreenScroll());
  const moved = useSharedValue(0);
  useAnimatedReaction(
    () => offset.value,
    (now, before) => {
      if (before !== null && now !== before) moved.value = Date.now();
    },
  );
  return useCallback(async () => {
    for (let wait = moved.value + SCROLL_REST_MS - Date.now(); wait > 0; wait = moved.value + SCROLL_REST_MS - Date.now()) await pause(wait);
  }, [moved]);
}

function useIdleTurn(key: string | null): boolean {
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    if (key === null) return;
    const id = requestIdleCallback(() => setReady(key), { timeout: IDLE_WAIT_MS });
    return () => cancelIdleCallback(id);
  }, [key]);
  return key !== null && ready === key;
}

function settle(): Promise<void> {
  return new Promise((resolve) => {
    let left = SETTLE_FRAMES;
    const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
    requestAnimationFrame(tick);
  });
}

function useCapture(ready: boolean, run: () => Promise<void>) {
  useEffect(() => {
    if (!ready) return;
    let live = true;
    void settle().then(() => (live ? run() : undefined));
    return () => {
      live = false;
    };
  }, [ready, run]);
}

function CardPlate({ item, width, rest }: { item: RankingItem; width: number; rest: () => Promise<void> }) {
  const key = spriteKey(item.game.id, width);
  const height = width * CARD_RATIO;
  const [art] = useState(() => cardArt(item));
  const baseRef = useRef<ComponentRef<typeof View>>(null);
  const overRef = useRef<ComponentRef<typeof View>>(null);
  const [drawn, setDrawn] = useState(0);
  const onDrawn = useCallback(() => setDrawn((count) => count + 1), []);
  useEffect(() => {
    taken.add(key);
    return () => void taken.delete(key);
  }, [key]);
  const run = useCallback(async () => {
    const base = await grab(baseRef, rest).catch(() => null);
    await idle();
    const over = base ? await grab(overRef, rest).catch(() => null) : null;
    if (base && over) {
      keepSprite(key, makeSprite(base, over, cardInk(item.game.id, width), art.layout === 'full' && !!art.cover));
      return;
    }
    const tried = (attempts.get().get(key) ?? 0) + 1;
    if (tried >= ATTEMPTS) keepSprite(key, null);
    else attempts.set(new Map(attempts.get()).set(key, tried));
  }, [art, item.game.id, key, rest, width]);
  useCapture(drawn >= 2, run);
  return (
    <>
      <View ref={baseRef} collapsable={false} style={{ width: width + CARD_ROOM * 2, height: height + CARD_ROOM * 2, padding: CARD_ROOM }}>
        <CardBase item={item} cover={art.cover} layout={art.layout} width={width} onDrawn={onDrawn} />
      </View>
      <View ref={overRef} collapsable={false} style={{ width, height }}>
        <CardOver item={item} cover={art.cover} layout={art.layout} ratio={art.ratio} width={width} onDrawn={onDrawn} />
      </View>
    </>
  );
}

function BackPlate({ width, rest }: { width: number; rest: () => Promise<void> }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [drawn, setDrawn] = useState(false);
  const onDrawn = useCallback(() => setDrawn(true), []);
  const run = useCallback(async () => {
    const image = await grab(ref, rest).catch(() => null);
    backs.set(new Map(backs.get()).set(backSlot(width), image));
  }, [rest, width]);
  useCapture(drawn, run);
  return (
    <View ref={ref} collapsable={false} style={{ width: width + CARD_ROOM * 2, height: width * CARD_RATIO + CARD_ROOM * 2, padding: CARD_ROOM }}>
      <CardBack width={width} onDrawn={onDrawn} />
    </View>
  );
}

function Warmer({ known, made, width }: { known: ReadonlyMap<string, CardSprite | null>; made: ReadonlyMap<number, SkImage | null>; width: number }) {
  const picture = useMemo(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
    canvas.concat(processTransform(Skia.Matrix(), [{ perspective: 900 }, { rotateY: 0.1 }, { scale: 1 / Math.max(1, width) }]));
    const paint = Skia.Paint();
    const shade = Skia.Color('#000000');
    for (const sprite of known.values()) if (sprite) drawCard(canvas, sprite, { alpha: 1, nx: 0.4, ny: 0.3, foil: true, dim: 0.5, shade });
    for (const back of made.values()) if (back) drawImageCard(canvas, back, paint, width, width * CARD_RATIO, 1);
    return recorder.finishRecordingAsPicture();
  }, [known, made, width]);
  return (
    <Canvas pointerEvents="none" style={styles.warmer}>
      <Picture picture={picture} />
    </Canvas>
  );
}

export function CardStudio({ items, width, paused = false }: { items: readonly RankingItem[]; width: number; paused?: boolean }) {
  const known = sprites.useValue();
  const made = backs.useValue();
  const tries = attempts.useValue();
  const needBack = width > 0 && !made.has(backSlot(width));
  useCoverVersion();
  const covers = items.map(cardCover).join('\n');
  useEffect(() => {
    for (const url of covers.split('\n')) void measureCover(url || null);
  }, [covers]);
  const next = width > 0 && !needBack ? nextToCapture(items, (item) => spriteKey(item.game.id, width), coverKnown, (key) => known.has(key) || taken.has(key)) : null;
  const nextKey = next ? spriteKey(next.game.id, width) : null;
  const plateKey = nextKey ? `${nextKey}#${tries.get(nextKey) ?? 0}` : null;
  const turn = paused ? null : needBack ? `back@${backSlot(width)}` : plateKey;
  const ready = useIdleTurn(turn);
  const rest = useScrollRest();
  return (
    <>
      <Warmer known={known} made={made} width={width} />
      {ready ? (
        <View pointerEvents="none" style={styles.hidden}>
          {needBack ? <BackPlate width={width} rest={rest} /> : next ? <CardPlate key={plateKey} item={next} width={width} rest={rest} /> : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', left: 0, top: 0, opacity: 0 },
  warmer: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0.01 },
});
