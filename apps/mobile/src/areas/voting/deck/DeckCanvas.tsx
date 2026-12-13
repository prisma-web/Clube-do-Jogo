import { memo, useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Picture, processTransform, Skia, type SkColor } from '@shopify/react-native-skia';
import { Easing, useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';
import type { RankingItem } from '@clube-do-jogo/domain';
import { drawBackCard, drawCard, type BackSprite, type CardSprite } from './card-ink';
import { cardStore } from './card-store';
import { cardPose, cardTilt, clampUnit, frontShowing, flipPose, impactTime, phase, pileSteps, stackDim, stackSteps } from './entrance';
import { cardRadius } from './geometry';
import { drawOver, drawUnder, type Burst } from './particles';
import { DECK_STYLE, DECK_TIMELINE as E } from './style';
import type { Tilt } from './tilt';

const WARM_STEP_MS = 150;
const dealEasing = Easing.bezierFn(0.18, 0.9, 0.28, 1.04);
const fanEasing = Easing.bezierFn(0.3, 1.25, 0.5, 1);
const fadeEasing = Easing.bezierFn(0, 0, 0.58, 1);

export interface CardMotion {
  x: SharedValue<number>;
  y: SharedValue<number>;
  fade: SharedValue<number>;
  px: SharedValue<number>;
  py: SharedValue<number>;
  pr: SharedValue<number>;
  ps: SharedValue<number>;
  po: SharedValue<number>;
  dim: SharedValue<number>;
}

export interface DeckScene {
  order: readonly number[];
  sprites: readonly (CardSprite | null)[];
  lively: readonly boolean[];
  top: number;
  pile: readonly { sprite: CardSprite | null; seed: number }[];
  back: BackSprite | null;
  warm: readonly CardSprite[];
}

export const EMPTY_SCENE: DeckScene = { order: [], sprites: [], lively: [], top: -1, pile: [], back: null, warm: [] };

export const DeckCanvas = memo(function DeckCanvas({ size, origin, width, height, clock, slots, scene, entering, fading, reduced, total, shade, burst, tilt }: {
  size: { width: number; height: number; top: number };
  origin: { x: number; y: number };
  width: number;
  height: number;
  clock: SharedValue<number>;
  slots: readonly CardMotion[];
  scene: SharedValue<DeckScene>;
  entering: SharedValue<boolean>;
  fading: SharedValue<boolean>;
  reduced: boolean;
  total: number;
  shade: string;
  burst: Burst | null;
  tilt: Tilt;
}) {
  const shadeColor = useMemo<SkColor>(() => Skia.Color(shade), [shade]);
  const black = useMemo<SkColor>(() => Skia.Color('#000000'), []);
  const tools = useMemo(() => {
    const dim = Skia.Paint();
    dim.setAntiAlias(true);
    const radius = cardRadius(width);
    return {
      recorder: Skia.PictureRecorder(),
      bounds: Skia.XYWHRect(0, 0, size.width, size.height),
      backInk: { outer: Skia.RRectXY(Skia.XYWHRect(0, 0, width, height), radius, radius), dim },
    };
  }, [height, size.height, size.width, width]);

  const ox = origin.x;
  const oy = origin.y;
  const picture = useDerivedValue(() => {
    const { recorder, bounds, backInk } = tools;
    const s = scene.get();
    const canvas = recorder.beginRecording(bounds);
    canvas.translate(ox, oy);
    const t = clock.get();
    if (entering.get() && t < total) {
      const held = impactTime(t, E.burstAt, DECK_STYLE.burst.hold);
      const showing = frontShowing(flipPose(phase(held, E.flipAt, E.flipDuration)).angle);
      const sweep = phase(held, E.burstAt, DECK_STYLE.burst.life);
      const shine = sweep > 0 && sweep < 1 ? Math.sin(sweep * Math.PI * 2) * 0.9 : 0;
      const built = held < E.dealStart ? phase(held, E.chargeAt, E.dealStart - E.chargeAt) : 0;
      const hit = held >= E.burstAt ? 1 - phase(held, E.burstAt, DECK_STYLE.burst.kickLife) : 0;
      const shake = built * built * DECK_STYLE.charge.shake + hit * hit * DECK_STYLE.burst.kick;
      canvas.save();
      if (shake > 0) canvas.translate(Math.sin(held * 0.19) * shake, Math.cos(held * 0.27) * shake);
      if (burst) drawUnder(canvas, burst, held, width, height);
      for (let depth = s.pile.length - 1; depth >= 0; depth--) {
        const card = s.pile[depth];
        const pose = cardPose(held, depth, card.seed, dealEasing, fanEasing);
        const front = showing && !!card.sprite;
        canvas.save();
        processTransform(canvas, pileSteps(held, depth, front ? 'front' : 'back', pose, width, height));
        const dim = depth > 0 ? fadeEasing(phase(held, E.fanAt, E.fanDuration)) * stackDim(depth) : 0;
        if (front && card.sprite) drawCard(canvas, card.sprite, { alpha: 1, nx: shine, ny: shine * -0.6, turnX: shine * 0.5, turnY: 0, foil: depth === 0, dim, shade: black });
        else if (s.back) drawBackCard(canvas, s.back, 1, showing ? dim : 0, black, backInk);
        canvas.restore();
      }
      if (burst) drawOver(canvas, burst, held, width, height);
      canvas.restore();
      return recorder.finishRecordingAsPicture();
    }
    const fade = fading.get() ? phase(t, 0, E.reducedDuration) : 1;
    for (const slot of s.order) {
      const m = slots[slot];
      const alpha = m.po.get() * m.fade.get() * fade;
      if (alpha <= 0) continue;
      const lively = s.lively[slot];
      const x = m.x.get();
      const y = m.y.get();
      const isTop = slot === s.top;
      const gx = isTop && !reduced ? tilt.x.get() : 0;
      const gy = isTop && !reduced ? tilt.y.get() : 0;
      canvas.save();
      processTransform(canvas, stackSteps({ px: m.px.get(), py: m.py.get(), pr: m.pr.get(), ps: m.ps.get(), x, y, gx, gy }, lively, reduced, width, height));
      const sprite = s.sprites[slot];
      if (sprite) {
        const lean = cardTilt(x, y, lively && !reduced, false);
        drawCard(canvas, sprite, { alpha, nx: clampUnit(lean.nx + gx * DECK_STYLE.tilt.foil), ny: clampUnit(lean.ny + gy * DECK_STYLE.tilt.foil), turnX: gx, turnY: gy, foil: isTop, dim: m.dim.get(), shade: shadeColor });
      } else if (s.back) {
        drawBackCard(canvas, s.back, alpha, m.dim.get(), shadeColor, backInk);
      }
      canvas.restore();
    }
    return recorder.finishRecordingAsPicture();
  }, [tools, scene, ox, oy, clock, entering, fading, total, slots, width, height, reduced, shadeColor, black, burst, tilt]);

  return (
    <Canvas pointerEvents="none" style={[styles.canvas, { top: size.top, width: size.width, height: size.height }]}>
      <Picture picture={picture} />
    </Canvas>
  );
});

export function SpriteWarmer({ scene, width }: { scene: SharedValue<DeckScene>; width: number }) {
  const tools = useMemo(() => ({ recorder: Skia.PictureRecorder(), bounds: Skia.XYWHRect(0, 0, 1, 1), shade: Skia.Color('#000000') }), []);
  const picture = useDerivedValue(() => {
    const { warm, back } = scene.get();
    const canvas = tools.recorder.beginRecording(tools.bounds);
    canvas.scale(1 / Math.max(1, width), 1 / Math.max(1, width));
    for (const sprite of warm) drawCard(canvas, sprite, { alpha: 1, nx: 0.4, ny: 0.3, turnX: 0.4, turnY: 0.3, foil: true, dim: 0.5, shade: tools.shade });
    if (back) drawBackCard(canvas, back, 1, 0, tools.shade, null);
    return tools.recorder.finishRecordingAsPicture();
  }, [tools, scene, width]);
  return (
    <Canvas pointerEvents="none" style={styles.warmer}>
      <Picture picture={picture} />
    </Canvas>
  );
}

export function DeckWarmup({ items, width }: { items: readonly RankingItem[]; width: number }) {
  const scene = useSharedValue<DeckScene>(EMPTY_SCENE);
  const ids = items.map((item) => item.game.id).join('\n');
  useEffect(() => {
    const drawn = new Set<CardSprite | BackSprite>();
    let pending: ReturnType<typeof setTimeout> | null = null;
    const next = () => {
      pending = null;
      const back = cardStore.back(width);
      if (back && !drawn.has(back)) {
        drawn.add(back);
        scene.set({ ...EMPTY_SCENE, back });
        schedule();
        return;
      }
      for (const id of ids ? ids.split('\n') : []) {
        const sprite = cardStore.sprite(id, width);
        if (!sprite || drawn.has(sprite)) continue;
        drawn.add(sprite);
        scene.set({ ...EMPTY_SCENE, warm: [sprite] });
        schedule();
        return;
      }
    };
    const schedule = () => {
      pending ??= setTimeout(next, WARM_STEP_MS);
    };
    const off = cardStore.subscribe(schedule);
    schedule();
    return () => {
      off();
      if (pending) clearTimeout(pending);
    };
  }, [ids, scene, width]);
  return <SpriteWarmer scene={scene} width={width} />;
}

const styles = StyleSheet.create({
  canvas: { position: 'absolute', left: 0 },
  warmer: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0.01 },
});
