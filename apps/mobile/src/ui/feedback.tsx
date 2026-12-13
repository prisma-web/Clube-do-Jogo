import { useEffect, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { revealPhase, SKELETON_PULSE_MS, SKELETON_PULSE_OPACITY } from '@clube-do-jogo/domain';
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

function useCalm() {
  const system = useReducedMotion();
  const [preferred] = useReduceMotion();
  return system || preferred;
}

const half = SKELETON_PULSE_MS / 2;
const pulseCurve = Easing.inOut(Easing.ease);

export function Skeleton({ className = '', style: extra }: { className?: string; style?: StyleProp<ViewStyle> }) {
  const calm = useCalm();
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.set(calm ? 1 : withRepeat(withSequence(withTiming(SKELETON_PULSE_OPACITY, { duration: half, easing: pulseCurve }), withTiming(1, { duration: half, easing: pulseCurve })), -1));
    return () => cancelAnimation(opacity);
  }, [calm, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className={`rounded-control bg-fill-3 ${className}`} style={[extra, style]} />;
}

export function SkeletonHold({ children }: { children: ReactNode }) {
  return (
    <View accessibilityLabel="Carregando conteúdo" pointerEvents="none" style={{ flexGrow: 1 }}>
      {children}
    </View>
  );
}

export function Arrival({ children }: { late?: boolean; children: ReactNode }) {
  return <>{children}</>;
}

export function useReveal(loading: boolean) {
  const hold = (skeleton: ReactNode) => <SkeletonHold>{skeleton}</SkeletonHold>;
  return { holding: loading, shown: loading, late: false, hold };
}

export function Reveal({ loading, skeleton, children }: { loading: boolean; skeleton: ReactNode; children?: ReactNode | (() => ReactNode) }) {
  if (loading) return <SkeletonHold>{skeleton}</SkeletonHold>;
  return <>{typeof children === 'function' ? children() : children}</>;
}

export function DelayedSkeleton({ loading, fallback, children }: { loading: boolean; fallback: ReactNode; children?: ReactNode | (() => ReactNode) }) {
  return (
    <Reveal loading={loading} skeleton={fallback}>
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
  const phase = revealPhase({ hasData: query.data !== undefined, failed: !!query.error });
  if (phase === 'skeleton') return <SkeletonHold>{skeleton ?? <ListSkeleton />}</SkeletonHold>;
  if (query.data !== undefined) return <>{empty && isEmpty?.(query.data) ? empty : children(query.data)}</>;
  return <EmptyState icon="alert-circle" title={errorTitle} message={query.error?.message} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void query.refetch()} />} />;
}
