import { memo, useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, ClipOp, Picture, processTransform, Skia, TileMode, type SkCanvas, type SkColor } from '@shopify/react-native-skia';
import { Easing, useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { DECK_MARK, DECK_SHADOW, DECK_SHOWS, deckBirthClip, deckFlipPose, deckKick, deckMarkPose, deckShownSide, impactTime, phase, type DeckShow, type RankingItem, type VoteChoice } from '@clube-do-jogo/domain';
import { drawBackCard, drawCard, drawMark, type BackSprite, type CardSprite } from './card-ink';
import { cardStore } from './card-store';
import { cardPose, cardTilt, clampUnit, pileSteps, stackDim, stackSteps, type Step } from './entrance';
import { cardRadius } from './geometry';
import { drawOver, drawUnder, type Burst } from './particles';
import { DECK_STYLE } from './style';
import { drawGlows, drawTags, glowStrength, type DeckTags } from './tags';
import type { Tilt } from './tilt';

const WARM_STEP_MS = 150;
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

function clipBirth(canvas: SkCanvas, inset: number, width: number, height: number) {
  'worklet';
  const { x, y, radius } = deckBirthClip(inset, width, height, cardRadius(width));
  canvas.clipRRect({ rect: { x, y, width: width - x * 2, height: height - y * 2 }, rx: radius, ry: radius }, ClipOp.Intersect, true);
}

export const DeckCanvas = memo(function DeckCanvas({ size, origin, width, height, clock, slots, scene, entering, fading, reduced, total, shade, burst, tilt, show, tags, tagPop }: {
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
  show: DeckShow;
  tags: DeckTags | null;
  tagPop: SharedValue<number>;
}) {
  const shadeColor = useMemo<SkColor>(() => Skia.Color(shade), [shade]);
  const black = useMemo<SkColor>(() => Skia.Color('#000000'), []);
  const white = useMemo<SkColor>(() => Skia.Color('#ffffff'), []);
  const tools = useMemo(() => {
    const dim = Skia.Paint();
    dim.setAntiAlias(true);
    const radius = cardRadius(width);
    const shadow = Skia.Paint();
    shadow.setAntiAlias(true);
    shadow.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: 0 }, { x: width, y: height }, DECK_SHADOW.colors.map((color) => Skia.Color(color)), [...DECK_SHADOW.stops], TileMode.Clamp));
    return {
      recorder: Skia.PictureRecorder(),
      bounds: Skia.XYWHRect(0, 0, size.width, size.height),
      backInk: { outer: Skia.RRectXY(Skia.XYWHRect(0, 0, width, height), radius, radius), dim },
      shadow,
    };
  }, [height, size.height, size.width, width]);

  const ox = origin.x;
  const oy = origin.y;
  const picture = useDerivedValue(() => {
    const { recorder, bounds, backInk, shadow } = tools;
    const s = scene.get();
    const canvas = recorder.beginRecording(bounds);
    canvas.translate(ox, oy);
    const t = clock.get();
    if (entering.get() && t < total) {
      const { enter, impact } = show;
      const held = impactTime(t, enter.burstAt, impact.hold);
      const { side, art } = deckShownSide(deckFlipPose(phase(held, enter.flipAt, enter.flipDuration), show).angle);
      const showing = art === 'front';
      const sweep = phase(held, enter.burstAt, impact.ms);
      const shine = sweep > 0 && sweep < 1 ? Math.sin(sweep * Math.PI * 2) * 0.9 : 0;
      const kick = deckKick(held, show);
      canvas.save();
      canvas.translate(kick.x, kick.y);
      if (burst) drawUnder(canvas, burst, held, width, height, show);
      for (let depth = s.pile.length - 1; depth >= 0; depth--) {
        const card = s.pile[depth];
        const pose = cardPose(held, depth, card.seed, height, show, fanEasing);
        if (!pose.shown) continue;
        const front = showing && !!card.sprite;
        const shaded = art === 'shadow' && !!card.sprite;
        canvas.save();
        processTransform(canvas, pileSteps(held, depth, front ? 'front' : side, pose, width, height, show));
        const dim = depth > 0 ? fadeEasing(phase(held, enter.fanAt, enter.fanDuration)) * stackDim(depth) : 0;
        if (front && card.sprite) drawCard(canvas, card.sprite, { alpha: 1, nx: shine, ny: shine * -0.6, turnX: shine * 0.5, turnY: 0, foil: depth === 0, dim, shade: black });
        else if (shaded && card.sprite) {
          drawCard(canvas, card.sprite, { alpha: 1, nx: 0, ny: 0, turnX: 0, turnY: 0, foil: false, dim: 0, shade: black });
          canvas.drawRRect(backInk.outer, shadow);
        } else if (s.back) {
          if (pose.inset > 0) clipBirth(canvas, pose.inset, width, height);
          drawBackCard(canvas, s.back, 1, showing ? dim : pose.glare, showing ? black : white, backInk);
        }
        canvas.restore();
      }
      const mark = s.back?.mark ? deckMarkPose(held, show) : null;
      if (mark && s.back?.mark) drawMark(canvas, s.back.mark, mark, width * (0.5 + mark.jitterX), height * (0.5 - mark.lift * (0.5 - DECK_MARK.top)) + width * mark.jitterY, width);
      if (burst) drawOver(canvas, burst, held, width, height, show);
      canvas.restore();
      return recorder.finishRecordingAsPicture();
    }
    const fade = fading.get() ? phase(t, 0, show.enter.reducedDuration) : 1;
    const signs: { steps: Step[]; x: number; y: number; alpha: number }[] = [];
    const glow: Record<VoteChoice, number> = { would_play: 0, would_not_play: 0, neutral: 0 };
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
      const steps = stackSteps({ px: m.px.get(), py: m.py.get(), pr: m.pr.get(), ps: m.ps.get(), x, y, gx, gy }, lively, reduced, width, height);
      canvas.save();
      processTransform(canvas, steps);
      const sprite = s.sprites[slot];
      if (sprite) {
        const lean = cardTilt(x, y, lively && !reduced, false);
        drawCard(canvas, sprite, { alpha, nx: clampUnit(lean.nx + gx * DECK_STYLE.tilt.foil), ny: clampUnit(lean.ny + gy * DECK_STYLE.tilt.foil), turnX: gx, turnY: gy, foil: isTop, dim: m.dim.get(), shade: shadeColor });
      } else if (s.back) {
        drawBackCard(canvas, s.back, alpha, m.dim.get(), shadeColor, backInk);
      }
      canvas.restore();
      if (tags && lively) {
        signs.push({ steps, x, y, alpha });
        glowStrength(tags, x, y, alpha, !isTop, glow);
      }
    }
    if (tags && signs.length) {
      canvas.save();
      canvas.translate(-ox, -oy);
      drawGlows(canvas, tags, glow);
      canvas.restore();
      for (const sign of signs) {
        canvas.save();
        processTransform(canvas, sign.steps);
        drawTags(canvas, tags, sign.x, sign.y, width, height, ox + width / 2, tagPop.get(), sign.alpha, reduced);
        canvas.restore();
      }
    }
    return recorder.finishRecordingAsPicture();
  }, [tools, scene, ox, oy, clock, entering, fading, total, slots, width, height, reduced, shadeColor, black, white, burst, tilt, show, tags, tagPop]);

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
    const mark = back?.mark ? deckMarkPose(DECK_SHOWS.quick.build.pressAt, DECK_SHOWS.quick) : null;
    if (mark && back?.mark) drawMark(canvas, back.mark, mark, width / 2, width / 2, width);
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
