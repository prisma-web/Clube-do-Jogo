import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { LOADER_DELAY_MS, LOADER_MIN_MS, loaderStep, SKELETON_FADE_MS, SKELETON_PULSE_MS, SKELETON_PULSE_OPACITY } from '@clube-do-jogo/domain';
import { useReduceMotion } from '@/lib/motion';
import { Button } from './button';
import { Icon, Text, type IconName } from './base';

export function EmptyState({ icon, title, message, action }: { icon?: IconName; title: string; message?: string; action?: ReactNode }) {
  return (
    <View className="items-center px-6 py-10">
      {icon ? (
        <View className="mb-2">
          <Icon name={icon} size={44} strokeWidth={1.5} color="label-3" />
        </View>
      ) : null}
      <Text className="text-center text-title3">{title}</Text>
      {message ? <Text className="mt-1 text-center text-subhead text-label-2">{message}</Text> : null}
      {action ? <View className="mt-3">{action}</View> : null}
    </View>
  );
}

const SkeletonBusy = createContext(false);

export function useDelayedFlag(value: boolean, delay = LOADER_DELAY_MS, minVisible = LOADER_MIN_MS) {
  const [shown, setShown] = useState(false);
  const shownAt = useRef(0);
  useEffect(() => {
    const step = loaderStep({ loading: value, shown, shownAt: shownAt.current, now: Date.now(), delay, minVisible });
    if (!step) return;
    const timer = setTimeout(() => {
      if (step.shown) shownAt.current = Date.now();
      setShown(step.shown);
    }, step.after);
    return () => clearTimeout(timer);
  }, [value, shown, delay, minVisible]);
  return shown;
}

function useCalm() {
  const system = useReducedMotion();
  const [preferred] = useReduceMotion();
  return system || preferred;
}

const half = SKELETON_PULSE_MS / 2;
const pulseCurve = Easing.inOut(Easing.ease);

export function Skeleton({ className = '', style: extra }: { className?: string; style?: StyleProp<ViewStyle> }) {
  const busy = useContext(SkeletonBusy);
  const calm = useCalm();
  const opacity = useSharedValue(busy ? 1 : 0);
  useEffect(() => {
    const pulse = calm ? withTiming(1, { duration: 0 }) : withRepeat(withSequence(withTiming(SKELETON_PULSE_OPACITY, { duration: half, easing: pulseCurve }), withTiming(1, { duration: half, easing: pulseCurve })), -1);
    if (busy) opacity.set(pulse);
    else opacity.set(withSequence(withDelay(LOADER_DELAY_MS, withTiming(1, { duration: SKELETON_FADE_MS, easing: Easing.out(Easing.ease) })), pulse));
    return () => cancelAnimation(opacity);
  }, [busy, calm, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className={`rounded-control bg-fill-3 ${className}`} style={[extra, style]} />;
}

export function SkeletonHold({ shown, children }: { shown: boolean; children: ReactNode }) {
  const opacity = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    opacity.set(withTiming(shown ? 1 : 0, { duration: shown ? SKELETON_FADE_MS : 0 }));
  }, [shown, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <SkeletonBusy.Provider value>
      <Animated.View accessibilityLabel={shown ? 'Carregando conteúdo' : undefined} accessibilityElementsHidden={!shown} importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'} pointerEvents="none" style={[{ flexGrow: 1 }, style]}>
        {children}
      </Animated.View>
    </SkeletonBusy.Provider>
  );
}

export function Arrival({ late, children }: { late: boolean; children: ReactNode }) {
  if (!late) return <>{children}</>;
  return (
    <Animated.View entering={FadeIn.duration(SKELETON_FADE_MS)} style={{ flexGrow: 1 }}>
      {children}
    </Animated.View>
  );
}

export function useReveal(loading: boolean, delay = LOADER_DELAY_MS, minVisible = LOADER_MIN_MS) {
  const shown = useDelayedFlag(loading, delay, minVisible);
  const [late] = useState(loading);
  const hold = (skeleton: ReactNode) => <SkeletonHold shown={shown}>{skeleton}</SkeletonHold>;
  return { holding: loading || shown, shown, late, hold };
}

export function Reveal({ loading, skeleton, children, delay = LOADER_DELAY_MS, minVisible = LOADER_MIN_MS }: { loading: boolean; skeleton: ReactNode; children?: ReactNode | (() => ReactNode); delay?: number; minVisible?: number }) {
  const { holding, late, hold } = useReveal(loading, delay, minVisible);
  if (holding) return hold(skeleton);
  return <Arrival late={late}>{typeof children === 'function' ? children() : children}</Arrival>;
}

export function DelayedSkeleton({ loading, fallback, children, delay, minVisible }: { loading: boolean; fallback: ReactNode; children?: ReactNode | (() => ReactNode); delay?: number; minVisible?: number }) {
  return (
    <Reveal loading={loading} skeleton={fallback} delay={delay} minVisible={minVisible}>
      {children}
    </Reveal>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <View className="gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} className="flex-row gap-3 rounded-card bg-surface-card p-3">
          <Skeleton className="aspect-[3/4] w-16 shrink-0" />
          <View className="flex-1 justify-center gap-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-7 w-full" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function QueryState<T>({ query, skeleton, empty, isEmpty, errorTitle = 'Não foi possível carregar', children }: { query: { data: T | undefined; error: Error | null; refetch: () => unknown }; skeleton?: ReactNode; empty?: ReactNode; isEmpty?: (data: T) => boolean; errorTitle?: string; children: (data: T) => ReactNode }) {
  const { holding, late, hold } = useReveal(query.data === undefined && !query.error);
  if (holding) return hold(skeleton ?? <ListSkeleton />);
  if (query.data !== undefined) return <Arrival late={late}>{empty && isEmpty?.(query.data) ? empty : children(query.data)}</Arrival>;
  return <EmptyState icon="alert-circle" title={errorTitle} message={query.error?.message} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void query.refetch()} />} />;
}
