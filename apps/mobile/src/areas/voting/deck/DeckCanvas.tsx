import { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Picture, processTransform, Skia, type SkColor } from '@shopify/react-native-skia';
import { Easing, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { QUICK_DECK_ENTRANCE as E } from '@clube-do-jogo/domain';
import { drawBackCard, drawCard, type BackSprite, type CardSprite } from './card-ink';
import { cardPose, cardTilt, frontShowing, flipPose, phase, pileSteps, stackDim, stackSteps } from './entrance';
import { cardRadius } from './geometry';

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

export const DeckCanvas = memo(function DeckCanvas({ size, origin, width, height, clock, slots, scene, entering, fading, reduced, total, shade }: {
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
      const showing = frontShowing(flipPose(phase(t, E.flipAt, E.flipDuration)).angle);
      for (let depth = s.pile.length - 1; depth >= 0; depth--) {
        const card = s.pile[depth];
        const pose = cardPose(t, depth, card.seed, dealEasing, fanEasing);
        const front = showing && !!card.sprite;
        canvas.save();
        processTransform(canvas, pileSteps(t, depth, front ? 'front' : 'back', pose, width, height));
        const dim = depth > 0 ? fadeEasing(phase(t, E.fanAt, E.fanDuration)) * stackDim(depth) : 0;
        if (front && card.sprite) drawCard(canvas, card.sprite, { alpha: 1, nx: 0, ny: 0, foil: depth === 0, dim, shade: black });
        else if (s.back) drawBackCard(canvas, s.back, 1, showing ? dim : 0, black, backInk);
        canvas.restore();
      }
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
      canvas.save();
      processTransform(canvas, stackSteps({ px: m.px.get(), py: m.py.get(), pr: m.pr.get(), ps: m.ps.get(), x, y }, lively, reduced, width, height));
      const sprite = s.sprites[slot];
      if (sprite) {
        const tilt = cardTilt(x, y, lively, reduced);
        drawCard(canvas, sprite, { alpha, nx: tilt.nx, ny: tilt.ny, foil: slot === s.top, dim: m.dim.get(), shade: shadeColor });
      } else if (s.back) {
        drawBackCard(canvas, s.back, alpha, m.dim.get(), shadeColor, backInk);
      }
      canvas.restore();
    }
    return recorder.finishRecordingAsPicture();
  }, [tools, scene, ox, oy, clock, entering, fading, total, slots, width, height, reduced, shadeColor, black]);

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
    for (const sprite of warm) drawCard(canvas, sprite, { alpha: 1, nx: 0.4, ny: 0.3, foil: true, dim: 0.5, shade: tools.shade });
    if (back) drawBackCard(canvas, back, 1, 0, tools.shade, null);
    return tools.recorder.finishRecordingAsPicture();
  }, [tools, scene, width]);
  return (
    <Canvas pointerEvents="none" style={styles.warmer}>
      <Picture picture={picture} />
    </Canvas>
  );
}

const styles = StyleSheet.create({
  canvas: { position: 'absolute', left: 0 },
  warmer: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0.01 },
});
