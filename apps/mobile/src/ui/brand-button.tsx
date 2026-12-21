import { useEffect, useMemo, useRef, useState } from 'react';
import Animated, { cancelAnimation, Easing, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Canvas, ClipOp, PaintStyle, Picture, Skia, type SkPaint, type SkPath } from '@shopify/react-native-skia';
import { BRAND_BUTTON_HOLD, BRAND_BUTTON_PULSE, BRAND_SLOT_COLORS, brandButtonPop, brandButtonPopMs, brandButtonRings, brandCharge, brandChargeStep, brandHoldShake, brandRectWedges, brandReleaseShake, brandReleaseShakeMs, brandRingAt, brandRingsMs, brandSoundLevel } from '@clube-do-jogo/domain';
import { brandStrike } from './brand-sound';
import { useCalm } from './feedback';
import { haptic } from './haptics';

const MARGIN = BRAND_BUTTON_PULSE.reachPx + BRAND_BUTTON_PULSE.chargeReachPx + BRAND_BUTTON_PULSE.width + BRAND_BUTTON_PULSE.chargeWidth;
const HOLD_MS = 60000;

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
  const held = useSharedValue(0);
  const fading = useSharedValue(0);
  const press = useSharedValue(0);
  const shake = useSharedValue(1);
  const charge = useDerivedValue(() => Math.max(brandCharge(held.get()), fading.get()));
  const strikeAt = useSharedValue(-1);
  const strikeCharge = useSharedValue(0);
  const released = useRef(0);
  const run = useRef(0);
  const [box, setBox] = useState<Box | null>(null);
  const [live, setLive] = useState(false);
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(idle.current), []);

  useAnimatedReaction(
    () => brandChargeStep(brandCharge(held.get())),
    (step, before) => {
      if (before !== null && step > before) scheduleOnRN(haptic.tick);
    },
  );

  const shine = useAnimatedStyle(() => ({ opacity: BRAND_BUTTON_HOLD.brighten * charge.get() }));

  const motion = useAnimatedStyle(() => {
    const wobble = held.get() > 0 ? brandHoldShake(calm ? 0 : held.get()) : brandReleaseShake(shake.get(), strikeCharge.get());
    return { transform: [{ translateX: wobble.x }, { rotate: `${wobble.degrees}deg` }, { scale: 1 - (1 - BRAND_BUTTON_HOLD.pressScale) * press.get() }] };
  });

  const rise = (after: number) => {
    press.set(withTiming(0, { duration: brandButtonPopMs(after), easing: brandButtonPop }));
  };
  const onPressIn = () => {
    run.current += 1;
    clearTimeout(idle.current);
    for (const value of [strikeAt, shake, fading]) cancelAnimation(value);
    strikeAt.set(-1);
    shake.set(1);
    fading.set(0);
    held.set(0);
    held.set(withTiming(HOLD_MS, { duration: HOLD_MS, easing: Easing.linear }));
    press.set(withTiming(1, { duration: BRAND_BUTTON_HOLD.pressMs }));
    setLive(!calm);
  };
  const onPressOut = () => {
    released.current = brandCharge(held.get());
    cancelAnimation(held);
    held.set(0);
    fading.set(released.current);
    fading.set(withTiming(0, { duration: BRAND_BUTTON_HOLD.pressMs * 2 }));
    rise(0);
    clearTimeout(idle.current);
    idle.current = setTimeout(() => setLive(false), 400);
  };
  const land = (c: number, current: number) => {
    brandStrike(c);
    if (calm || current !== run.current) return;
    const total = brandRingsMs(brandButtonRings(c));
    clearTimeout(idle.current);
    setLive(true);
    strikeAt.set(0);
    strikeAt.set(withTiming(total, { duration: total, easing: Easing.linear }));
    idle.current = setTimeout(() => {
      strikeAt.set(-1);
      setLive(false);
    }, total + 50);
  };
  const strike = () => {
    const c = released.current;
    released.current = 0;
    const full = brandSoundLevel(c) === 'strong';
    const wait = calm ? 0 : brandReleaseShakeMs(c);
    const current = run.current;
    strikeCharge.set(c);
    if (!wait) {
      land(c, current);
      return full;
    }
    press.set(1);
    shake.set(0);
    shake.set(withTiming(1, { duration: wait, easing: Easing.linear }));
    setTimeout(() => {
      if (current === run.current) rise(c);
      land(c, current);
    }, wait);
    return full;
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
    motion,
    onPressIn,
    onPressOut,
    strike,
    onLayout: (width: number, height: number) => {
      if (!box || box.width !== width || box.height !== height || box.radius !== radius) setBox({ width, height, radius });
    },
  };
}
