import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Picture, processTransform, Skia, type SkCanvas, type SkColor, type SkImage, type SkPaint } from '@shopify/react-native-skia';
import { Easing, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { QUICK_DECK_ENTRANCE as E } from '@clube-do-jogo/domain';
import { drawCard, drawImageCard, type CardSprite } from './card-ink';
import { cardPose, cardTilt, frontShowing, flipPose, phase, pileSteps, stackDim, stackSteps, type Step } from './entrance';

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

export interface SceneCard {
  sprite: CardSprite | null;
  motion: CardMotion;
  lively: boolean;
}

export interface PileCard {
  sprite: CardSprite | null;
  seed: number;
}

function concat(canvas: SkCanvas, steps: Step[]) {
  'worklet';
  canvas.concat(processTransform(Skia.Matrix(), steps));
}

function drawBack(canvas: SkCanvas, back: SkImage | null, paint: SkPaint, width: number, height: number, alpha: number) {
  'worklet';
  if (back) drawImageCard(canvas, back, paint, width, height, alpha);
}

export function DeckCanvas({ size, origin, width, height, clock, pile, stack, back, entering, fading, reduced, total, shade }: {
  size: { width: number; height: number };
  origin: { x: number; y: number };
  width: number;
  height: number;
  clock: SharedValue<number>;
  pile: readonly PileCard[];
  stack: readonly SceneCard[];
  back: SkImage | null;
  entering: boolean;
  fading: boolean;
  reduced: boolean;
  total: number;
  shade: string;
}) {
  const shadeColor = useMemo<SkColor>(() => Skia.Color(shade), [shade]);
  const black = useMemo<SkColor>(() => Skia.Color('#000000'), []);
  const backPaint = useMemo(() => {
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    return paint;
  }, []);
  const scene = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, size.width, size.height));
    canvas.translate(origin.x, origin.y);
    const t = clock.get();
    if (entering && t < total) {
      for (let depth = pile.length - 1; depth >= 0; depth--) {
        const card = pile[depth];
        const pose = cardPose(t, depth, card.seed, dealEasing, fanEasing);
        const showing = frontShowing(flipPose(phase(t, E.flipAt, E.flipDuration)).angle);
        canvas.save();
        concat(canvas, pileSteps(t, depth, showing ? 'front' : 'back', pose, width, height));
        if (showing && card.sprite) {
          const dim = depth > 0 ? fadeEasing(phase(t, E.fanAt, E.fanDuration)) * stackDim(depth) : 0;
          drawCard(canvas, card.sprite, { alpha: 1, nx: 0, ny: 0, foil: depth === 0, dim, shade: black });
        } else {
          drawBack(canvas, back, backPaint, width, height, 1);
        }
        canvas.restore();
      }
      return recorder.finishRecordingAsPicture();
    }
    const fade = fading ? phase(t, 0, E.reducedDuration) : 1;
    for (const card of stack) {
      const m = card.motion;
      const alpha = m.po.get() * m.fade.get() * fade;
      if (alpha <= 0) continue;
      const x = m.x.get();
      const y = m.y.get();
      canvas.save();
      concat(canvas, stackSteps({ px: m.px.get(), py: m.py.get(), pr: m.pr.get(), ps: m.ps.get(), x, y }, card.lively, reduced, width, height));
      if (card.sprite) {
        const tilt = cardTilt(x, y, card.lively, reduced);
        drawCard(canvas, card.sprite, { alpha, nx: tilt.nx, ny: tilt.ny, foil: card.lively, dim: m.dim.get(), shade: shadeColor });
      } else {
        drawBack(canvas, back, backPaint, width, height, alpha);
      }
      canvas.restore();
    }
    return recorder.finishRecordingAsPicture();
  });
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width: size.width, height: size.height }]}>
      <Picture picture={scene} />
    </Canvas>
  );
}
