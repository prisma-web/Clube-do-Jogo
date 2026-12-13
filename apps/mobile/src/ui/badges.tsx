import { useEffect, useRef, type ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useRadius } from '@/theme';
import { easeOutExpo } from '@/theme/motion';
import { Text } from './base';
import { RollingNumber } from './rolling-number';

const badgeTones = {
  alert: { box: 'bg-sys-red-solid', ink: 'text-white' },
  accent: { box: 'bg-accent-solid', ink: 'text-accent-fg' },
  neutral: { box: 'bg-fill-2', ink: 'text-label-2' },
} as const;

export function Badge({ count, dot, tone = 'alert', className = '', label, children }: { count?: number; dot?: boolean; tone?: keyof typeof badgeTones; className?: string; label?: string; children?: ReactNode }) {
  if (!children && !dot && !count) return null;
  const { box, ink } = badgeTones[tone];
  if (dot) return <View accessibilityRole={label ? 'image' : undefined} accessibilityLabel={label} className={`size-2.5 rounded-full ${box} ${className}`} />;
  const text = children ?? ((count ?? 0) > 99 ? '99+' : count);
  return (
    <View accessibilityLabel={label} className={`h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 ${box} ${className}`}>
      <Text className={`tabular text-caption2 font-semibold ${ink}`}>{text}</Text>
    </View>
  );
}

const bubbleTones = { quote: 'bg-fill-3', theirs: 'bg-bg-2', mine: 'bg-bubble-mine' } as const;

export function Bubble({ tone = 'quote', className = '', style, ...props }: ViewProps & { tone?: keyof typeof bubbleTones; className?: string }) {
  const card = useRadius('card');
  return <View className={`min-w-0 px-3 py-2 ${bubbleTones[tone]} ${className}`} style={[{ borderRadius: Math.min(card, 18) }, style]} {...props} />;
}

export type Count = { value: number | string; label: string };

export function Counts({ items, align = 'start', className = '' }: { items: readonly Count[]; align?: 'start' | 'center'; className?: string }) {
  const shown = items.filter((item) => item.value !== 0);
  if (!shown.length) return null;
  return (
    <View className={`flex-row flex-wrap gap-x-5 gap-y-1 ${className}`}>
      {shown.map((item) => (
        <View key={item.label} className={align === 'center' ? 'items-center' : ''}>
          {typeof item.value === 'number' ? <RollingNumber value={item.value} className="text-headline text-label" /> : <Text className="tabular text-headline text-label">{item.value}</Text>}
          <Text numberOfLines={1} className={`text-caption text-label-2 ${align === 'center' ? 'text-center' : ''}`}>
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export interface IndicatorBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const LEAD_MS = 240;
const TRAIL_MS = 340;
const glide = (to: number, leads: boolean) => withTiming(to, { duration: leads ? LEAD_MS : TRAIL_MS, easing: easeOutExpo });

export function Indicator({ target, className = '' }: { target: IndicatorBox | null; className?: string }) {
  const reduced = useReducedMotion();
  const previous = useRef<IndicatorBox | null>(null);
  const left = useSharedValue(0);
  const top = useSharedValue(0);
  const right = useSharedValue(0);
  const bottom = useSharedValue(0);
  const shown = useSharedValue(0);
  const l = target?.left;
  const t = target?.top;
  const r = target?.right;
  const b = target?.bottom;
  useEffect(() => {
    const from = previous.current;
    if (l === undefined || t === undefined || r === undefined || b === undefined) {
      previous.current = null;
      shown.set(0);
      return;
    }
    previous.current = { left: l, top: t, right: r, bottom: b };
    shown.set(1);
    if (!from || reduced) {
      left.set(l);
      top.set(t);
      right.set(r);
      bottom.set(b);
      return;
    }
    const dx = l - from.left || r - from.right;
    const dy = t - from.top || b - from.bottom;
    left.set(glide(l, dx < 0));
    right.set(glide(r, dx > 0));
    top.set(glide(t, dy < 0));
    bottom.set(glide(b, dy > 0));
  }, [l, t, r, b, reduced, left, top, right, bottom, shown]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.get(),
    left: left.get(),
    top: top.get(),
    width: right.get() - left.get(),
    height: bottom.get() - top.get(),
  }));
  return <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className={`absolute ${className}`} style={style} />;
}
