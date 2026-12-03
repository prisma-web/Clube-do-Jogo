import { useEffect, type ReactNode } from 'react';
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
  withTiming,
  type EntryOrExitLayoutType,
} from 'react-native-reanimated';
import { EASE_OUT, PRESS_TIMING, TAP_TIMING } from '@/lib/motion';
import { useNativeTheme } from '@/theme';
import { staggerDelay } from './retrospective-format';

const BasePressable = Animated.createAnimatedComponent(Pressable);
const BAR_TIMING = { duration: 560, easing: EASE_OUT } as const;

export function useStaggeredEntrance(index: number): EntryOrExitLayoutType | undefined {
  const { reduceMotion } = useNativeTheme();
  if (reduceMotion) return undefined;
  return FadeInDown.delay(staggerDelay(index, false)).duration(320).easing(EASE_OUT).withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] });
}

export function useStepEntrance(direction: 1 | -1): EntryOrExitLayoutType | undefined {
  const { reduceMotion } = useNativeTheme();
  if (reduceMotion) return undefined;
  return (direction > 0 ? FadeInRight : FadeInLeft).duration(240).easing(EASE_OUT);
}

export function useFadeEntrance(): EntryOrExitLayoutType | undefined {
  const { reduceMotion } = useNativeTheme();
  if (reduceMotion) return undefined;
  return FadeInDown.duration(280).easing(EASE_OUT).withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] });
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
    if (!reduceMotion) scale.set(withTiming(0.96, PRESS_TIMING));
    onPressIn?.(event);
  }

  function pressOut(event: GestureResponderEvent) {
    scale.set(reduceMotion ? 1 : withTiming(1, PRESS_TIMING));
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

export function useDotWidth(active: boolean, inactive = 8, activeWidth = 22) {
  const { reduceMotion } = useNativeTheme();
  const width = useSharedValue(active ? activeWidth : inactive);
  useEffect(() => {
    const target = active ? activeWidth : inactive;
    width.set(reduceMotion ? target : withTiming(target, TAP_TIMING));
  }, [active, activeWidth, inactive, reduceMotion, width]);
  return useAnimatedStyle(() => ({ width: width.get() }));
}
