import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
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

export function Skeleton({ className = '' }: { className?: string }) {
  const p = useSharedValue(0.55);
  useEffect(() => {
    p.set(withRepeat(withTiming(1, { duration: 900 }), -1, true));
  }, [p]);
  const style = useAnimatedStyle(() => ({ opacity: p.get() }));
  return <Animated.View className={`rounded-control bg-fill-3 ${className}`} style={style} />;
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View accessibilityLabel="Carregando conteúdo" className="gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} className="flex-row gap-3 rounded-card bg-surface-card p-3">
          <Skeleton className="aspect-[3/4] w-16 shrink-0" />
          <View className="flex-1 justify-center gap-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function QueryState<T>({ query, skeleton, empty, isEmpty, errorTitle = 'Não foi possível carregar', children }: { query: { data: T | undefined; error: Error | null; refetch: () => unknown }; skeleton?: ReactNode; empty?: ReactNode; isEmpty?: (data: T) => boolean; errorTitle?: string; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) {
    if (empty && isEmpty?.(query.data)) return <>{empty}</>;
    return <>{children(query.data)}</>;
  }
  if (query.error)
    return <EmptyState icon="alert-circle" title={errorTitle} message={query.error.message} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void query.refetch()} />} />;
  return <>{skeleton ?? <ListSkeleton />}</>;
}
