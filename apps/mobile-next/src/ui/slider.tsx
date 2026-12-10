import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, type DerivedValue, type SharedValue } from 'react-native-reanimated';
import { isWorkletFunction, scheduleOnRN } from 'react-native-worklets';
import { REM } from '@/theme';
import { haptic } from './base';

const THUMB = 1.5 * REM;

export type SliderValue = number | SharedValue<number> | DerivedValue<number>;

function snap(value: number, min: number, max: number, step: number) {
  'worklet';
  const stepped = min + Math.round((value - min) / step) * step;
  return Math.min(max, Math.max(min, Math.round(stepped * 1e6) / 1e6));
}

function share(value: number, min: number, max: number) {
  'worklet';
  return max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
}

export function Slider({
  min,
  max,
  step,
  value,
  onChange,
  label,
  format = String,
  ticks = false,
  className = '',
}: {
  min: number;
  max: number;
  step: number;
  value: SliderValue;
  onChange: (value: number) => void;
  label: string;
  format?: (value: number) => string;
  ticks?: boolean;
  className?: string;
}) {
  const live = typeof value === 'number' ? null : value;
  const level = useSharedValue(typeof value === 'number' ? value : min);
  const width = useSharedValue(1);
  const [mirror, setMirror] = useState(min);
  const now = typeof value === 'number' ? value : mirror;
  const onUI = isWorkletFunction(onChange);

  useEffect(() => {
    if (typeof value === 'number') level.set(value);
  }, [level, value]);

  useAnimatedReaction(
    () => (live ? snap(live.get(), min, max, step) : null),
    (next, before) => {
      if (next !== null && next !== before) scheduleOnRN(setMirror, next);
    },
  );

  const pick = (x: number) => {
    'worklet';
    const next = snap(min + ((x - THUMB / 2) / Math.max(1, width.get() - THUMB)) * (max - min), min, max, step);
    if (next === (live ? live.get() : level.get())) return;
    level.set(next);
    if (ticks) scheduleOnRN(haptic.tick);
    if (onUI) onChange(next);
    else scheduleOnRN(onChange, next);
  };
  const drag = usePanGesture({
    activeOffsetX: [-2, 2],
    failOffsetY: [-12, 12],
    onActivate: (e) => {
      pick(e.x);
    },
    onUpdate: (e) => {
      pick(e.x);
    },
  });
  const tap = useTapGesture({
    onActivate: (e) => {
      pick(e.x);
    },
  });
  const gesture = useCompetingGestures(drag, tap);

  const fill = useAnimatedStyle(() => ({ width: THUMB / 2 + share(live ? live.get() : level.get(), min, max) * (width.get() - THUMB) }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: share(live ? live.get() : level.get(), min, max) * (width.get() - THUMB) }] }));

  const nudge = (direction: 1 | -1) => {
    const next = snap(now + direction * step, min, max, step);
    if (next === now) return;
    level.set(next);
    onChange(next);
  };

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now, text: format(now) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        onLayout={(e) => width.set(Math.max(1, e.nativeEvent.layout.width))}
        className={`h-11 justify-center ${className}`}
      >
        <View className="h-1.5 overflow-hidden rounded-full bg-fill-2">
          <Animated.View className="h-full rounded-full bg-accent" style={fill} />
        </View>
        <Animated.View className="absolute left-0 rounded-full border-hairline border-separator bg-accent" style={[{ width: THUMB, height: THUMB }, thumb]} />
      </View>
    </GestureDetector>
  );
}
