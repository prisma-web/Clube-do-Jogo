import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import Animated, { interpolateColor, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { spring, timing } from '@/theme/motion';
import { useColors, useDark, useRadius } from '@/theme';
import { haptic, Icon, Press, Text, type IconName } from './base';
import { pageAt, thumbOffset } from './pager-position';

const TAP_HOLD_MS = 1200;

export function Chip({ label, icon, selected, onPress, disabled, role, size = 'md' }: { label: string; icon?: IconName; selected?: boolean; onPress?: () => void; disabled?: boolean; role?: 'tab' | 'radio' | 'button'; size?: 'sm' | 'md' }) {
  return (
    <Press
      label={label}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={role === 'tab' ? 'tab' : role === 'radio' ? 'radio' : 'button'}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      className={`shrink-0 flex-row items-center gap-1.5 rounded-button ${size === 'sm' ? 'h-7 px-3' : 'h-9 px-3.5'} ${selected ? 'bg-accent-soft' : 'bg-fill-3'} ${disabled ? 'opacity-70' : ''}`}
    >
      {icon ? <Icon name={icon} size={16} color={selected ? 'accent-text' : 'label-2'} /> : null}
      <Text className={`${size === 'sm' ? 'text-footnote' : 'text-subhead'} ${selected ? 'font-semibold text-accent-text' : 'text-label-2'}`}>{label}</Text>
    </Press>
  );
}

export function ChipRow({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} className="-mx-4 grow-0" contentContainerClassName="gap-2 px-4 py-1">
      {children}
    </ScrollView>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

export function Segmented<T extends string>({ value, options, onChange, label, size = 'md', block, className = '', position }: { value: T; options: readonly SegmentOption<T>[]; onChange: (value: T) => void; label?: string; size?: 'sm' | 'md'; block?: boolean; className?: string; position?: SharedValue<number> }) {
  const [natural, setNatural] = useState<Record<string, number>>({});
  const [box, setBox] = useState(0);
  const measured = options.every((o) => natural[o.value] !== undefined);
  const seg = block ? (box ? (box - 4) / options.length : 0) : measured ? Math.ceil(Math.max(...options.map((o) => natural[o.value]))) + 1 : 0;
  const count = options.length;
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const chosen = useSharedValue(index);
  const x = useSharedValue(0);
  const placed = useSharedValue(0);
  const aim = useRef<{ index: number; seg: number } | null>(null);
  const moveTo = (next: number) => {
    const last = aim.current;
    if (last && last.index === next && last.seg === seg) return;
    aim.current = { index: next, seg };
    chosen.set(next);
    if (!seg) return;
    if (last && last.seg === seg && placed.get()) x.set(withSpring(next * seg, spring.snappy));
    else {
      x.set(next * seg);
      placed.set(1);
    }
  };
  useEffect(() => {
    if (!position) moveTo(index);
  });
  const tapped = useSharedValue(-1);
  const tapX = useSharedValue(0);
  useAnimatedReaction(
    () => (position && tapped.get() >= 0 ? Math.abs(position.get() - tapped.get()) < 0.02 : false),
    (arrived) => {
      if (arrived) tapped.set(-1);
    },
  );
  useEffect(() => {
    if (!position) return undefined;
    const release = setTimeout(() => tapped.set(-1), TAP_HOLD_MS);
    return () => clearTimeout(release);
  }, [index, position, tapped]);
  const tap = (next: number) => {
    if (!position || !seg) return;
    tapX.set(tapped.get() >= 0 ? tapX.get() : thumbOffset(position.get(), count, seg));
    tapX.set(withSpring(next * seg, spring.snappy));
    tapped.set(next);
  };
  const at = useDerivedValue(() => (position ? (tapped.get() >= 0 ? tapped.get() : position.get()) : chosen.get()));
  const thumb = useAnimatedStyle(() => (position ? { opacity: 1, transform: [{ translateX: tapped.get() >= 0 ? tapX.get() : thumbOffset(position.get(), count, seg) }] } : { opacity: placed.get(), transform: [{ translateX: x.get() }] }));
  const dark = useDark();
  const radius = Math.max(0, useRadius('button') - 2);
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      onLayout={block ? (e: LayoutChangeEvent) => setBox(e.nativeEvent.layout.width) : undefined}
      className={`flex-row rounded-button bg-fill-3 p-0.5 ${block ? 'self-stretch' : 'self-start'} ${className}`}
    >
      {seg ? (
        <Animated.View
          pointerEvents="none"
          className={`absolute bottom-0.5 left-0.5 top-0.5 ${dark ? 'bg-fill' : 'bg-white'}`}
          style={[{ width: seg, borderRadius: radius, elevation: 2, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }, thumb]}
        />
      ) : null}
      {options.map((o, i) => (
        <SegmentItem
          key={o.value}
          option={o}
          on={o.value === value}
          place={i}
          count={count}
          at={at}
          size={size}
          block={block}
          width={!block && measured ? seg : undefined}
          onLayout={
            block || measured
              ? undefined
              : (e: LayoutChangeEvent) => {
                  const width = e.nativeEvent.layout.width;
                  setNatural((n) => (n[o.value] === width ? n : { ...n, [o.value]: width }));
                }
          }
          onPress={() => {
            if (pageAt(at.get(), count) === i) return;
            haptic.tick();
            if (!position) moveTo(i);
            else tap(i);
            onChange(o.value);
          }}
        />
      ))}
    </View>
  );
}

function SegmentFace({ option, on, size }: { option: SegmentOption<string>; on: boolean; size: 'sm' | 'md' }) {
  const text = size === 'sm' ? 'text-footnote' : 'text-subhead';
  return (
    <>
      {option.icon ? <Icon name={option.icon} size={size === 'sm' ? 14 : 16} strokeWidth={on ? 2.4 : 2} color={on ? 'label' : 'label-2'} /> : null}
      <View className="min-w-0 shrink">
        <Text accessible={false} numberOfLines={1} className={`${text} ${on ? 'font-semibold text-label' : 'text-label-2'}`}>
          {option.label}
        </Text>
        {on ? null : (
          <Text accessible={false} numberOfLines={1} className={`h-0 font-semibold opacity-0 ${text}`}>
            {option.label}
          </Text>
        )}
      </View>
    </>
  );
}

function SegmentItem({ option, on, place, count, at, size, block, width, onLayout, onPress }: { option: SegmentOption<string>; on: boolean; place: number; count: number; at: SharedValue<number>; size: 'sm' | 'md'; block?: boolean; width?: number; onLayout?: (e: LayoutChangeEvent) => void; onPress: () => void }) {
  const lit = useAnimatedStyle(() => ({ opacity: pageAt(at.get(), count) === place ? 1 : 0 }));
  const dim = useAnimatedStyle(() => ({ opacity: pageAt(at.get(), count) === place ? 0 : 1 }));
  return (
    <Press
      feedback="none"
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      label={option.label}
      onLayout={onLayout}
      onPress={onPress}
      className={`items-center justify-center ${block ? 'flex-1 px-2' : 'px-3.5'} ${size === 'sm' ? 'h-7' : 'h-10'}`}
      style={width ? { width } : undefined}
    >
      <View className="min-w-0 max-w-full">
        <Animated.View className="min-w-0 flex-row items-center gap-1.5" style={dim}>
          <SegmentFace option={option} on={false} size={size} />
        </Animated.View>
        <Animated.View pointerEvents="none" className="absolute inset-y-0 -left-2 -right-2 flex-row items-center justify-center gap-1.5" style={lit}>
          <SegmentFace option={option} on size={size} />
        </Animated.View>
      </View>
    </Press>
  );
}

export function Switch({ value, onChange, label, disabled }: { value: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  const p = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    p.set(withTiming(value ? 1 : 0, timing.quick));
  }, [value, p]);
  const [off, on] = useColors(['fill', 'sys-green'] as const);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.get(), [0, 1], [off, on]) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: p.get() * 20 }] }));
  return (
    <Press
      feedback="none"
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      label={label}
      disabled={disabled}
      onPress={() => {
        haptic.tick();
        onChange(!value);
      }}
      className={disabled ? 'opacity-50' : ''}
    >
      <Animated.View className="h-[31px] w-[51px] justify-center rounded-full px-0.5" style={track}>
        <Animated.View className="size-[27px] rounded-full bg-white" style={[{ elevation: 2, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 2 } }, knob]} />
      </Animated.View>
    </Press>
  );
}
