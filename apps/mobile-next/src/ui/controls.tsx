import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { spring, timing } from '@/theme/motion';
import { useColors, useDark, useRadius } from '@/theme';
import { haptic, Icon, Press, Text, type IconName } from './base';

export function Chip({ label, icon, selected, onPress, disabled, role }: { label: string; icon?: IconName; selected?: boolean; onPress?: () => void; disabled?: boolean; role?: 'tab' | 'radio' | 'button' }) {
  return (
    <Press
      label={label}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={role === 'tab' ? 'tab' : role === 'radio' ? 'radio' : 'button'}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      className={`h-9 shrink-0 flex-row items-center gap-1.5 rounded-button px-3.5 ${selected ? 'bg-accent-soft' : 'bg-fill-3'} ${disabled ? 'opacity-70' : ''}`}
    >
      {icon ? <Icon name={icon} size={16} color={selected ? 'accent-text' : 'label-2'} /> : null}
      <Text className={`text-subhead ${selected ? 'font-semibold text-accent-text' : 'text-label-2'}`}>{label}</Text>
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

export function Segmented<T extends string>({ value, options, onChange, label, className = '' }: { value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; label?: string; className?: string }) {
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useSharedValue(0);
  const seg = options.length ? (width - 4) / options.length : 0;
  useEffect(() => {
    x.set(withSpring(index * seg, spring.snappy));
  }, [index, seg, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const dark = useDark();
  const radius = useRadius('button');
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} className={`flex-row rounded-button bg-fill-3 p-0.5 ${className}`}>
      {width > 0 ? (
        <Animated.View
          pointerEvents="none"
          className={`absolute bottom-0.5 left-0.5 top-0.5 ${dark ? 'bg-fill' : 'bg-white'}`}
          style={[{ width: seg, borderRadius: Math.max(0, radius - 2), elevation: 2, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }, thumb]}
        />
      ) : null}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Press
            key={o.value}
            feedback="none"
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            label={o.label}
            onPress={() => {
              if (on) return;
              haptic.tick();
              onChange(o.value);
            }}
            className="h-8 flex-1 items-center justify-center px-3"
          >
            <Text numberOfLines={1} className={`text-subhead ${on ? 'font-semibold text-label' : 'text-label-2'}`}>
              {o.label}
            </Text>
          </Press>
        );
      })}
    </View>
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
