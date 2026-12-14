import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { SAVE_POINT_IMPACT_MS, SAVE_POINT_MS, SAVE_POINT_REDUCED_MS, SAVE_POINT_SPARKS } from '@clube-do-jogo/domain';
import { useColor, useRadius } from '@/theme';
import { haptic } from '@/ui/base';
import { useCalm } from '@/ui/feedback';

export const useSavePointMs = () => (useCalm() ? SAVE_POINT_REDUCED_MS : SAVE_POINT_MS);

function phase(ms: number, from: number, to: number) {
  'worklet';
  const p = Math.min(1, Math.max(0, (ms - from) / (to - from)));
  return 1 - (1 - p) * (1 - p) * (1 - p);
}

function Spark({ spark, color, time }: { spark: (typeof SAVE_POINT_SPARKS)[number]; color: string; time: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const ms = time.get();
    const out = phase(ms, SAVE_POINT_IMPACT_MS, 600);
    return {
      opacity: ms < SAVE_POINT_IMPACT_MS ? 0 : 1 - phase(ms, 380, 620),
      transform: [{ translateX: spark.x * out }, { translateY: spark.y * out }, { scale: interpolate(out, [0, 0.3, 1], [0.4, 1.3, 0.6]) }],
    };
  });
  return <Animated.View style={[{ position: 'absolute', left: `${spark.left}%`, top: `${spark.top}%`, marginLeft: -spark.size / 2, marginTop: -spark.size / 2, width: spark.size, height: spark.size, backgroundColor: color }, style]} />;
}

function Impact({ primary, time, calm }: { primary: boolean; time: SharedValue<number>; calm: boolean }) {
  const radius = useRadius('button');
  const accent = useColor('accent');
  const accentText = useColor('accent-text');
  const ink = useColor(primary ? 'accent-fg' : 'accent');
  const flash = useAnimatedStyle(() => {
    const ms = time.get();
    if (calm) return { opacity: 0.35 * Math.sin(Math.PI * Math.min(1, ms / SAVE_POINT_REDUCED_MS)) };
    return { opacity: ms < SAVE_POINT_IMPACT_MS ? 0 : 0.7 * (1 - phase(ms, SAVE_POINT_IMPACT_MS, 320)) };
  });
  const shine = useAnimatedStyle(() => {
    const ms = time.get();
    const p = phase(ms, 150, 540);
    return { opacity: p > 0 && p < 1 ? 0.55 : 0, transform: [{ translateX: `${p * 140 - 40}%` }] };
  });
  const ring = useAnimatedStyle(() => {
    const ms = time.get();
    const p = phase(ms, SAVE_POINT_IMPACT_MS, 520);
    return { opacity: ms < SAVE_POINT_IMPACT_MS ? 0 : 1 - p, transform: [{ scaleX: 1 + 0.22 * p }, { scaleY: 1 + 0.7 * p }] };
  });
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink }, flash]} />
        {calm ? null : (
          <Animated.View style={[StyleSheet.absoluteFill, shine]}>
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: '10%', width: '22%', backgroundColor: ink, transform: [{ skewX: '-20deg' }] }} />
          </Animated.View>
        )}
      </View>
      {calm ? null : (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: 2, borderColor: accent }, ring]} />
          {SAVE_POINT_SPARKS.map((spark, index) => (
            <Spark key={index} spark={spark} color={index % 2 ? accentText : accent} time={time} />
          ))}
        </>
      )}
    </View>
  );
}

function useSavePointClock(playing: boolean, calm: boolean) {
  const time = useSharedValue(0);
  useEffect(() => {
    if (!playing) return undefined;
    const length = calm ? SAVE_POINT_REDUCED_MS : SAVE_POINT_MS;
    time.set(0);
    time.set(withTiming(length, { duration: length, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    return () => {
      cancelAnimation(time);
      time.set(0);
    };
  }, [playing, calm, time]);
  return time;
}

export function SavePointLabel({ playing, children }: { playing: boolean; children: ReactNode }) {
  const calm = useCalm();
  const time = useSavePointClock(playing, calm);
  const pop = useAnimatedStyle(() => {
    if (calm) return { transform: [{ scaleX: 1 }, { scaleY: 1 }] };
    const ms = time.get();
    const frames = [0, 70, SAVE_POINT_IMPACT_MS, 210, 310, 400];
    return {
      transform: [
        { scaleX: interpolate(ms, frames, [1, 1.08, 1.04, 1.18, 0.96, 1], 'clamp') },
        { scaleY: interpolate(ms, frames, [1, 0.72, 0.9, 1.26, 0.94, 1], 'clamp') },
      ],
    };
  });
  return <Animated.View style={[{ flexShrink: 1 }, pop]}>{children}</Animated.View>;
}

export function SavePoint({ playing, primary, grow, children }: { playing: boolean; primary: boolean; grow: number; children: ReactNode }) {
  const calm = useCalm();
  const time = useSavePointClock(playing, calm);
  useEffect(() => {
    if (!playing || calm) return undefined;
    const impact = setTimeout(haptic.lift, SAVE_POINT_IMPACT_MS);
    return () => clearTimeout(impact);
  }, [playing, calm]);
  return (
    <View style={{ flexGrow: grow, flexShrink: 1, flexBasis: 'auto', minWidth: 0, zIndex: playing ? 1 : 0 }}>
      {children}
      {playing ? <Impact primary={primary} time={time} calm={calm} /> : null}
    </View>
  );
}
