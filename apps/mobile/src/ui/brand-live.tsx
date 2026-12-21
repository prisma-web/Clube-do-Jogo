import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { Canvas, ClipOp, PaintStyle, Picture, Skia, type SkCanvas, type SkPaint, type SkPath } from '@shopify/react-native-skia';
import {
  BRAND_BUBBLE,
  BRAND_BUTTONS,
  BRAND_FINISH,
  BRAND_FINISH_MS,
  BRAND_FINISH_PULSE_AT,
  BRAND_HALF,
  BRAND_MINI_PULSE,
  BRAND_PULSE,
  BRAND_SHAPE,
  BRAND_SINK,
  BRAND_SLOT_COLORS,
  advanceMotionClock,
  brandFinishPose,
  brandLogoRings,
  brandPlayPose,
  brandPressMs,
  brandPressPose,
  brandRingAt,
  brandRingsMs,
  brandSinkLook,
  planBrandPlay,
  type BrandPlan,
} from '@clube-do-jogo/domain';
import { BrandBubble } from './brand-mark';

const FX_SPAN = 2.2;
const FINISH_RING = { delayMs: BRAND_FINISH_PULSE_AT, ms: BRAND_FINISH.pulseMs, reach: BRAND_FINISH.reach, alpha: BRAND_FINISH.alpha, width: 1 };

export interface BrandMarkMotion {
  clock: SharedValue<number>;
  pressAt: SharedValue<number>;
  pressCharge: SharedValue<number>;
  playAt: SharedValue<number>;
  finishAt: SharedValue<number>;
  plan: SharedValue<BrandPlan | null>;
  live: boolean;
  press: (charge?: number) => void;
  play: () => void;
  finish: (onDone?: () => void) => void;
  reset: () => void;
}

export function useBrandMarkMotion(): BrandMarkMotion {
  const clock = useSharedValue(0);
  const pressAt = useSharedValue(-1);
  const pressCharge = useSharedValue(0);
  const playAt = useSharedValue(-1);
  const finishAt = useSharedValue(-1);
  const plan = useSharedValue<BrandPlan | null>(null);
  const [live, setLive] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const frame = useFrameCallback((info) => clock.set(advanceMotionClock(clock.get(), info.timeSincePreviousFrame)), false);
  useEffect(() => frame.setActive(live), [frame, live]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const controls = useMemo(() => {
    const later = (ms: number, then: () => void) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(then, ms);
    };
    const reset = () => {
      clearTimeout(timer.current);
      pressAt.set(-1);
      playAt.set(-1);
      finishAt.set(-1);
      plan.set(null);
      setLive(false);
    };
    return {
      clock,
      pressAt,
      pressCharge,
      playAt,
      finishAt,
      plan,
      reset,
      press: (charge = 0) => {
        if (finishAt.get() >= 0) {
          clearTimeout(timer.current);
          finishAt.set(-1);
          playAt.set(-1);
          plan.set(null);
        }
        pressAt.set(clock.get());
        pressCharge.set(charge);
        setLive(true);
        if (playAt.get() < 0) later(brandPressMs(charge) + brandRingsMs(brandLogoRings(charge)), reset);
      },
      play: () => {
        clearTimeout(timer.current);
        plan.set(planBrandPlay());
        playAt.set(clock.get());
        finishAt.set(-1);
        setLive(true);
      },
      finish: (onDone?: () => void) => {
        finishAt.set(clock.get());
        setLive(true);
        later(BRAND_FINISH_MS + 40, () => {
          onDone?.();
          reset();
        });
      },
    };
  }, [clock, pressAt, pressCharge, playAt, finishAt, plan]);
  return useMemo(() => ({ ...controls, live }), [controls, live]);
}

interface Pose {
  x: number[];
  y: number[];
  scale: number[];
  sink: number[];
  flash: number[];
  over: number;
  rings: { x: number; y: number; progress: number; alpha: number; button: number }[];
  body: number;
  markScale: number;
  opacity: number;
}

const HOME_X = BRAND_BUTTONS.map((button) => button.x);
const HOME_Y = BRAND_BUTTONS.map((button) => button.y);

function poseAt(motion: BrandMarkMotion): Pose {
  'worklet';
  const t = motion.clock.get();
  const plan = motion.plan.get();
  const playAt = motion.playAt.get();
  const finishAt = motion.finishAt.get();
  const pressAt = motion.pressAt.get();
  const pose: Pose = { x: [...HOME_X], y: [...HOME_Y], scale: [1, 1, 1, 1], sink: [0, 0, 0, 0], flash: [0, 0, 0, 0], over: -1, rings: [], body: 0, markScale: 1, opacity: 1 };
  if (plan && playAt >= 0) {
    const play = brandPlayPose(plan, (finishAt >= 0 ? finishAt : t) - playAt);
    for (let i = 0; i < 4; i++) {
      pose.x[i] = finishAt >= 0 ? HOME_X[play.settled[i]] : play.x[i];
      pose.y[i] = finishAt >= 0 ? HOME_Y[play.settled[i]] : play.y[i];
      if (finishAt < 0) {
        pose.scale[i] = play.scale[i];
        pose.sink[i] = play.sink[i];
        pose.flash[i] = play.flash[i];
      }
    }
    if (finishAt < 0) {
      pose.over = play.over;
      pose.rings = play.rings;
    }
  }
  if (finishAt >= 0) {
    const f = brandFinishPose(t - finishAt);
    for (let i = 0; i < 4; i++) {
      pose.x[i] *= 1 - f.gather;
      pose.y[i] *= 1 - f.gather;
      pose.scale[i] *= f.buttonScale;
      pose.sink[i] = f.sink;
      pose.flash[i] = Math.max(pose.flash[i], f.flash);
    }
    pose.body = f.sink;
    pose.markScale = f.markScale;
    pose.opacity = f.opacity;
  }
  if (pressAt >= 0) {
    const p = brandPressPose(t - pressAt, motion.pressCharge.get());
    for (let i = 0; i < 4; i++) {
      pose.sink[i] = Math.max(pose.sink[i], p.sink);
      pose.flash[i] = Math.max(pose.flash[i], p.flash);
    }
    pose.body = p.sink;
  }
  return pose;
}

function useButtonStyles(pose: SharedValue<Pose>, index: number, unit: number) {
  const move = useAnimatedStyle(() => {
    const p = pose.get();
    return {
      zIndex: p.over === index ? 2 : 1,
      transform: [{ translateX: (p.x[index] - HOME_X[index]) * BRAND_SHAPE.offset * unit }, { translateY: (p.y[index] - HOME_Y[index]) * BRAND_SHAPE.offset * unit }, { scale: p.scale[index] }],
    };
  });
  const hole = useAnimatedStyle(() => ({ opacity: brandSinkLook(pose.get().sink[index]).hole }));
  const sink = useAnimatedStyle(() => {
    const look = brandSinkLook(pose.get().sink[index]);
    return { transform: [{ translateY: look.y * unit }, { scale: look.scale }] };
  });
  const shade = useAnimatedStyle(() => ({ opacity: brandSinkLook(pose.get().sink[index]).shade }));
  const shine = useAnimatedStyle(() => ({ opacity: pose.get().flash[index] * 0.55 }));
  return { move, hole, sink, shade, shine };
}

interface FxKit {
  bubble: SkPath;
  wedges: SkPath[];
  paints: SkPaint[];
}

function fxKit(): FxKit {
  const bubble = Skia.Path.MakeFromSVGString(BRAND_BUBBLE)!;
  const far = BRAND_HALF * 20;
  const wedges = [0, 1, 2, 3].map((slot) => {
    const angle = -Math.PI / 2 + (slot * Math.PI) / 2;
    return Skia.Path.Polygon(
      [
        { x: 0, y: 0 },
        { x: Math.cos(angle - Math.PI / 4) * far, y: Math.sin(angle - Math.PI / 4) * far },
        { x: Math.cos(angle + Math.PI / 4) * far, y: Math.sin(angle + Math.PI / 4) * far },
      ],
      true,
    );
  });
  const paints = BRAND_SLOT_COLORS.map((color) => {
    const paint = Skia.Paint();
    paint.setColor(Skia.Color(color));
    paint.setStyle(PaintStyle.Stroke);
    paint.setAntiAlias(true);
    return paint;
  });
  return { bubble, wedges, paints };
}

function drawPulse(canvas: SkCanvas, kit: FxKit, scale: number, widthUnits: number, alpha: number) {
  'worklet';
  canvas.save();
  canvas.scale(scale, scale);
  for (let slot = 0; slot < 4; slot++) {
    const paint = kit.paints[slot];
    paint.setStrokeWidth(widthUnits / scale);
    paint.setAlphaf(alpha);
    canvas.save();
    canvas.clipPath(kit.wedges[slot], ClipOp.Intersect, true);
    canvas.drawPath(kit.bubble, paint);
    canvas.restore();
  }
  canvas.restore();
}

function MarkFx({ motion, pose, size }: { motion: BrandMarkMotion; pose: SharedValue<Pose>; size: number }) {
  const kit = useMemo(() => fxKit(), []);
  const span = size * FX_SPAN;
  const unit = size / (BRAND_HALF * 2);
  const pulseUnits = Math.max(1.6, size / 30) / unit;
  const miniUnits = Math.max(1.2, size / 44) / unit;
  const picture = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, span, span));
    canvas.translate(span / 2, span / 2);
    canvas.scale(unit, unit);
    const t = motion.clock.get();
    const pressAt = motion.pressAt.get();
    if (pressAt >= 0) {
      for (const ring of brandLogoRings(motion.pressCharge.get())) {
        const state = brandRingAt(ring, t - pressAt);
        if (state) drawPulse(canvas, kit, BRAND_PULSE.from + (ring.reach - BRAND_PULSE.from) * state.progress, pulseUnits * ring.width, state.alpha);
      }
    }
    const finishAt = motion.finishAt.get();
    if (finishAt >= 0) {
      const state = brandRingAt(FINISH_RING, t - finishAt);
      if (state) drawPulse(canvas, kit, BRAND_PULSE.from + (FINISH_RING.reach - BRAND_PULSE.from) * state.progress, pulseUnits, state.alpha);
    }
    for (const ring of pose.get().rings) {
      const paint = kit.paints[ring.button];
      paint.setStrokeWidth(miniUnits);
      paint.setAlphaf(ring.alpha);
      const radius = BRAND_SHAPE.radius * (BRAND_MINI_PULSE.from + (BRAND_MINI_PULSE.to - BRAND_MINI_PULSE.from) * ring.progress);
      canvas.drawCircle(ring.x * BRAND_SHAPE.offset, ring.y * BRAND_SHAPE.offset, radius, paint);
    }
    return recorder.finishRecordingAsPicture();
  });
  return (
    <Canvas pointerEvents="none" style={{ position: 'absolute', left: (size - span) / 2, top: (size - span) / 2, width: span, height: span }}>
      <Picture picture={picture} />
    </Canvas>
  );
}

export interface BrandDot {
  light: SharedValue<number>;
  pop: SharedValue<number>;
}

export function BrandMarkLive({ motion, size, dots }: { motion: BrandMarkMotion; size: number; dots?: readonly BrandDot[] }) {
  const unit = size / (BRAND_HALF * 2);
  const dot = BRAND_SHAPE.radius * 2 * unit;
  const hole = BRAND_SINK.hole * 2 * unit;
  const pose = useDerivedValue(() => poseAt(motion));
  const root = useAnimatedStyle(() => {
    const p = pose.get();
    return { opacity: p.opacity, transform: [{ translateY: BRAND_SINK.body * p.body * unit }, { scale: (1 - BRAND_SINK.bodyShrink * p.body) * p.markScale }] };
  });
  const styles = [useButtonStyles(pose, 0, unit), useButtonStyles(pose, 1, unit), useButtonStyles(pose, 2, unit), useButtonStyles(pose, 3, unit)];
  const lit = [useLit(dots?.[0]), useLit(dots?.[1]), useLit(dots?.[2]), useLit(dots?.[3])];
  return (
    <View style={{ width: size, height: size }}>
      {motion.live ? <MarkFx motion={motion} pose={pose} size={size} /> : null}
      <Animated.View style={[{ width: size, height: size }, root]}>
        <BrandBubble size={size} />
        {BRAND_BUTTONS.map((button, index) => (
          <Animated.View
            key={button.color}
            style={[{ position: 'absolute', left: (BRAND_HALF + button.x * BRAND_SHAPE.offset) * unit - dot / 2, top: (BRAND_HALF + button.y * BRAND_SHAPE.offset) * unit - dot / 2, width: dot, height: dot }, styles[index].move]}
          >
            {motion.live ? <Animated.View style={[{ position: 'absolute', left: (dot - hole) / 2, top: (dot - hole) / 2, width: hole, height: hole, borderRadius: hole / 2, backgroundColor: '#000' }, styles[index].hole]} /> : null}
            <Animated.View style={styles[index].sink}>
              <Animated.View style={[{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: button.color }, lit[index]]} />
              {motion.live ? <Animated.View style={[{ position: 'absolute', width: dot, height: dot, borderRadius: dot / 2, backgroundColor: '#000' }, styles[index].shade]} /> : null}
              <Animated.View style={[{ position: 'absolute', width: dot, height: dot, borderRadius: dot / 2, backgroundColor: '#fff' }, styles[index].shine]} />
            </Animated.View>
          </Animated.View>
        ))}
      </Animated.View>
    </View>
  );
}

function useLit(dot: BrandDot | undefined) {
  return useAnimatedStyle(() => (dot ? { opacity: dot.light.get(), transform: [{ scale: dot.pop.get() }] } : { opacity: 1 }));
}
