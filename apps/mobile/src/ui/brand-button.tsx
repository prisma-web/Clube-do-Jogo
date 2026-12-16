import { useEffect, useMemo, useRef, useState } from 'react';
import Animated, { cancelAnimation, Easing, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Canvas, ClipOp, PaintStyle, Picture, Skia, type SkPaint, type SkPath } from '@shopify/react-native-skia';
import { BRAND_BUTTON_HOLD, BRAND_BUTTON_PULSE, BRAND_CHARGE, BRAND_SLOT_COLORS, brandButtonRings, brandChargeStep, brandRectWedges, brandRingAt, brandRingsMs } from '@clube-do-jogo/domain';
import { brandStrike } from './brand-sound';
import { useCalm } from './feedback';
import { haptic } from './haptics';

const MARGIN = BRAND_BUTTON_PULSE.reachPx + BRAND_BUTTON_PULSE.chargeReachPx + BRAND_BUTTON_PULSE.width + BRAND_BUTTON_PULSE.chargeWidth;
const CHARGE_MS = BRAND_CHARGE.fullMs - BRAND_CHARGE.startMs;

interface Box {
  width: number;
  height: number;
  radius: number;
}

function ringPaints(): SkPaint[] {
  return BRAND_SLOT_COLORS.map((color) => {
    const paint = Skia.Paint();
    paint.setColor(Skia.Color(color));
    paint.setStyle(PaintStyle.Stroke);
    paint.setAntiAlias(true);
    return paint;
  });
}

function wedgePaths({ width, height, radius }: Box): SkPath[] {
  return brandRectWedges(width, height, radius).map((points) => Skia.Path.Polygon(points.map((p) => ({ x: p.x + MARGIN, y: p.y + MARGIN })), true));
}

function RingCanvas({ box, charge, strikeAt, strikeCharge }: { box: Box; charge: SharedValue<number>; strikeAt: SharedValue<number>; strikeCharge: SharedValue<number> }) {
  const paints = useMemo(() => ringPaints(), []);
  const wedges = useMemo(() => wedgePaths(box), [box]);
  const width = box.width + MARGIN * 2;
  const height = box.height + MARGIN * 2;
  const picture = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, width, height));
    const ring = (grow: number, stroke: number, alpha: number) => {
      if (alpha <= 0.001) return;
      const r = Math.min(box.radius, box.height / 2) + grow;
      const rect = Skia.RRectXY(Skia.XYWHRect(MARGIN - grow, MARGIN - grow, box.width + grow * 2, box.height + grow * 2), r, r);
      for (let slot = 0; slot < 4; slot++) {
        const paint = paints[slot];
        paint.setStrokeWidth(stroke);
        paint.setAlphaf(alpha);
        canvas.save();
        canvas.clipPath(wedges[slot], ClipOp.Intersect, true);
        canvas.drawRRect(rect, paint);
        canvas.restore();
      }
    };
    const at = strikeAt.get();
    if (at >= 0) {
      for (const spec of brandButtonRings(strikeCharge.get())) {
        const state = brandRingAt(spec, at);
        if (state) ring(spec.reach * state.progress + spec.width / 2, spec.width, state.alpha);
      }
    } else ring(BRAND_BUTTON_PULSE.width / 2, BRAND_BUTTON_PULSE.width, BRAND_BUTTON_PULSE.previewAlpha * charge.get());
    return recorder.finishRecordingAsPicture();
  });
  return (
    <Canvas pointerEvents="none" style={{ position: 'absolute', left: -MARGIN, top: -MARGIN, width, height }}>
      <Picture picture={picture} />
    </Canvas>
  );
}

export function useBrandButton(present: boolean, enabled: boolean, radius: number) {
  const calm = useCalm();
  const charge = useSharedValue(0);
  const strikeAt = useSharedValue(-1);
  const strikeCharge = useSharedValue(0);
  const released = useRef(0);
  const [box, setBox] = useState<Box | null>(null);
  const [live, setLive] = useState(false);
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(idle.current), []);

  useAnimatedReaction(
    () => brandChargeStep(charge.get()),
    (step, before) => {
      if (before !== null && step > before) scheduleOnRN(haptic.tick);
    },
  );

  const shine = useAnimatedStyle(() => ({ opacity: BRAND_BUTTON_HOLD.brighten * charge.get() }));

  const onPressIn = () => {
    clearTimeout(idle.current);
    cancelAnimation(strikeAt);
    strikeAt.set(-1);
    charge.set(0);
    charge.set(withDelay(BRAND_CHARGE.startMs, withTiming(1, { duration: CHARGE_MS, easing: Easing.linear })));
    setLive(!calm);
  };
  const onPressOut = () => {
    released.current = charge.get();
    cancelAnimation(charge);
    charge.set(withTiming(0, { duration: BRAND_BUTTON_HOLD.pressMs * 2 }));
    clearTimeout(idle.current);
    idle.current = setTimeout(() => setLive(false), 400);
  };
  const strike = () => {
    const c = released.current;
    brandStrike(c);
    if (calm) return;
    const total = brandRingsMs(brandButtonRings(c));
    clearTimeout(idle.current);
    setLive(true);
    strikeCharge.set(c);
    strikeAt.set(0);
    strikeAt.set(withTiming(total, { duration: total, easing: Easing.linear }));
    idle.current = setTimeout(() => {
      strikeAt.set(-1);
      setLive(false);
    }, total + 50);
  };
  const layer = present ? (
    <>
      {live && box ? <RingCanvas box={box} charge={charge} strikeAt={strikeAt} strikeCharge={strikeCharge} /> : null}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: radius, backgroundColor: '#fff' }, shine]} />
    </>
  ) : null;
  return {
    enabled: present && enabled,
    layer,
    onPressIn,
    onPressOut,
    strike,
    onLayout: (width: number, height: number) => {
      if (!box || box.width !== width || box.height !== height || box.radius !== radius) setBox({ width, height, radius });
    },
  };
}
