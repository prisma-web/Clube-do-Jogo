import { useEffect, useRef, type ReactNode } from 'react';
import { Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type EntryOrExitLayoutType,
} from 'react-native-reanimated';
import { useNativeTheme } from '@/theme';
import { staggerDelay } from './retrospective-format';

const BasePressable = Animated.createAnimatedComponent(Pressable);
const PRESS_SPRING = { damping: 18, stiffness: 340, mass: 0.6 } as const;
const BAR_TIMING = { duration: 560, easing: Easing.out(Easing.cubic) } as const;

export function useStaggeredEntrance(index: number): EntryOrExitLayoutType | undefined {
  const { reduceMotion } = useNativeTheme();
  if (reduceMotion) return undefined;
  return FadeInDown.delay(staggerDelay(index, false)).duration(320).withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] });
}

export function useStepEntrance(direction: 1 | -1): EntryOrExitLayoutType | undefined {
  const { reduceMotion } = useNativeTheme();
  if (reduceMotion) return undefined;
  return (direction > 0 ? FadeInRight : FadeInLeft).duration(240);
}

export function useFadeEntrance(): EntryOrExitLayoutType | undefined {
  const { reduceMotion } = useNativeTheme();
  if (reduceMotion) return undefined;
  return FadeInDown.duration(280).withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] });
}

export function AnimatedPressable({ style, entering, onPressIn, onPressOut, children, ...props }: Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  entering?: EntryOrExitLayoutType;
  children?: ReactNode;
}) {
  const { reduceMotion } = useNativeTheme();
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  function pressIn(event: GestureResponderEvent) {
    if (!reduceMotion) scale.set(withSpring(0.96, PRESS_SPRING));
    onPressIn?.(event);
  }

  function pressOut(event: GestureResponderEvent) {
    scale.set(reduceMotion ? 1 : withSpring(1, PRESS_SPRING));
    onPressOut?.(event);
  }

  return (
    <BasePressable {...props} entering={entering} onPressIn={pressIn} onPressOut={pressOut} style={[style, pressStyle]}>
      {children}
    </BasePressable>
  );
}

export function AnimatedFill({ percent, style, children }: { percent: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const { reduceMotion } = useNativeTheme();
  const width = useSharedValue(reduceMotion ? percent : 0);
  useEffect(() => {
    width.set(reduceMotion ? percent : withTiming(percent, BAR_TIMING));
  }, [percent, reduceMotion, width]);
  const fillStyle = useAnimatedStyle(() => ({ width: `${width.get()}%` }));
  return <Animated.View style={[style, fillStyle]}>{children}</Animated.View>;
}

export function useLoopProgress(active: boolean, duration: number) {
  const progress = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(progress);
      progress.set(0);
      return;
    }
    progress.set(withRepeat(withSequence(withTiming(1, { duration, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 0 })), -1, false));
    return () => cancelAnimation(progress);
  }, [active, duration, progress]);
  return progress;
}

export function PulseHalo({ size, color }: { size: number; color: string }) {
  const theme = useNativeTheme();
  const progress = useLoopProgress(theme.animated, 1600);
  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - progress.get()),
    transform: [{ scale: 1 + progress.get() * 0.28 }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: color }, haloStyle]}
    />
  );
}

export function useSlidingIndicator(index: number, segmentWidth: number) {
  const { reduceMotion } = useNativeTheme();
  const offset = useSharedValue(index * segmentWidth);
  const measuredWidth = useRef(segmentWidth);
  useEffect(() => {
    const target = index * segmentWidth;
    const resized = measuredWidth.current !== segmentWidth;
    measuredWidth.current = segmentWidth;
    offset.set(reduceMotion || resized ? target : withSpring(target, { damping: 20, stiffness: 220, mass: 0.8 }));
  }, [index, offset, reduceMotion, segmentWidth]);
  return useAnimatedStyle(() => ({ width: segmentWidth, transform: [{ translateX: offset.get() }] }));
}

export function useDotWidth(active: boolean, inactive = 8, activeWidth = 22) {
  const { reduceMotion } = useNativeTheme();
  const width = useSharedValue(active ? activeWidth : inactive);
  useEffect(() => {
    const target = active ? activeWidth : inactive;
    width.set(reduceMotion ? target : withTiming(target, { duration: 240 }));
  }, [active, activeWidth, inactive, reduceMotion, width]);
  return useAnimatedStyle(() => ({ width: width.get() }));
}
