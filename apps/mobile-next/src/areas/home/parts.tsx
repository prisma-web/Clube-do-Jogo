import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { calendarTile } from '@clube-do-jogo/domain/when';
import type { GameLog } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { useRadius } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { Skeleton } from '@/ui/feedback';
import { Stars } from '@/ui/rating';

export function Bubble({ children, className = '' }: { children: ReactNode; className?: string }) {
  const card = useRadius('card');
  return (
    <View className={`min-w-0 bg-fill-3 px-3 py-2 ${className}`} style={{ borderRadius: Math.min(card, 18) }}>
      {children}
    </View>
  );
}

export function ReviewText({ text, masked, clamp, className = '' }: { text: string; masked: boolean; clamp?: boolean; className?: string }) {
  const [revealed, setRevealed] = useState(false);
  const card = useRadius('card');
  if (masked && !revealed)
    return (
      <View className={`min-h-11 flex-row items-center justify-between gap-3 bg-fill-3 pl-3 pr-1 ${className}`} style={{ borderRadius: Math.max(0, card - 4) }}>
        <View className="min-w-0 flex-row items-center gap-2">
          <Icon name="eye-off" size={16} color="label-2" />
          <Text numberOfLines={1} className="text-subhead text-label-2">
            Contém spoilers
          </Text>
        </View>
        <Press feedback="none" label="Mostrar" onPress={() => setRevealed(true)} className="h-9 shrink-0 justify-center rounded-button px-3">
          <Text className="text-subhead font-medium text-accent-text">Mostrar</Text>
        </Press>
      </View>
    );
  return (
    <Bubble className={className}>
      <Text numberOfLines={clamp ? 4 : undefined} className="text-callout text-label">
        {text}
      </Text>
    </Bubble>
  );
}

export function LogMarks({ log }: { log: Pick<GameLog, 'rating' | 'review'> }) {
  if (!log.rating && !log.review) return null;
  return (
    <View className="min-w-0 flex-row items-center gap-2">
      <Stars rating={log.rating} size="sm" />
      {log.review ? (
        <View accessibilityRole="image" accessibilityLabel="Tem resenha">
          <Icon name="message-square-text" size={14} color="label-2" />
        </View>
      ) : null}
    </View>
  );
}

export function DateTile({ date, size = 44 }: { date: string; size?: number }) {
  const tile = calendarTile(date);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="shrink-0 items-center justify-center rounded-control bg-fill-3" style={{ width: size, height: size }}>
      <Text className="text-caption2 font-semibold leading-3 text-accent-text">{tile.month}</Text>
      <Text className="tabular text-title3 font-semibold leading-6 text-label">{tile.day}</Text>
    </View>
  );
}

export function Badge({ count, label }: { count: number; label: string }) {
  if (count <= 0) return null;
  return (
    <View accessibilityRole="text" accessibilityLabel={label} className="h-5 min-w-5 items-center justify-center rounded-full bg-sys-red px-1.5">
      <Text className="tabular text-caption font-semibold text-white">{count > 99 ? '99+' : count}</Text>
    </View>
  );
}

export function HomeSection({ title, href, children }: { title: string; href?: string | null; children: ReactNode }) {
  return (
    <View accessibilityLabel={title}>
      {href ? (
        <Press feedback="none" label={title} onPress={() => go(href)} className="min-h-11 flex-row items-center gap-1 self-start">
          <Text accessibilityRole="header" display className="text-title3 text-label">
            {title}
          </Text>
          <Icon name="chevron-right" size={20} color="label-3" />
        </Press>
      ) : (
        <View className="min-h-11 justify-center">
          <Text accessibilityRole="header" display className="text-title3 text-label">
            {title}
          </Text>
        </View>
      )}
      {children}
    </View>
  );
}

export function Shelf({ label, gap = 12, children }: { label: string; gap?: number; children: ReactNode }) {
  return (
    <ScrollView horizontal accessibilityLabel={label} showsHorizontalScrollIndicator={false} className="-mx-4" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 4, gap }}>
      {children}
    </ScrollView>
  );
}

export function SectionsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View accessibilityLabel="Carregando" className="gap-6">
      {Array.from({ length: count }, (_, section) => (
        <View key={section}>
          <View className="h-11 justify-center">
            <Skeleton className="h-6 w-36" />
          </View>
          <View className="flex-row gap-3 overflow-hidden pt-1">
            {Array.from({ length: 4 }, (_, index) => (
              <View key={index} className="w-[6.25rem]">
                <Skeleton className="aspect-[264/374] w-full" />
                <Skeleton className="mt-2 h-4 w-4/5" />
                <Skeleton className="mt-1 h-3.5 w-1/3" />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
