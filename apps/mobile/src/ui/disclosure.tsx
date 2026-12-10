import { useEffect, useState, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { timing } from '@/theme/motion';
import { Icon, Press, Text } from './base';

export interface DisclosureProps {
  summary: ReactNode;
  meta?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  triggerClassName?: string;
  contentClassName?: string;
  children: ReactNode;
}

export function Disclosure({ summary, meta, open: openProp, defaultOpen = false, onOpenChange, className = '', triggerClassName = '', contentClassName = '', children }: DisclosureProps) {
  const [inner, setInner] = useState(defaultOpen);
  const open = openProp ?? inner;
  const reduced = useReducedMotion();
  const progress = useSharedValue(open ? 1 : 0);
  const size = useSharedValue(0);

  useEffect(() => {
    if (reduced) progress.set(open ? 1 : 0);
    else progress.set(withTiming(open ? 1 : 0, open ? timing.disclose : timing.discloseOut));
  }, [open, reduced, progress]);

  const frame = useAnimatedStyle(() => ({ height: size.get() * progress.get(), opacity: progress.get() }));
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${progress.get() * 180}deg` }] }));

  const toggle = () => {
    if (openProp === undefined) setInner(!open);
    onOpenChange?.(!open);
  };

  return (
    <View className={className}>
      <Press feedback="row" accessibilityState={{ expanded: open }} onPress={toggle} className={`min-h-11 flex-row items-center gap-3 ${triggerClassName}`}>
        <View className="min-w-0 flex-1">{typeof summary === 'string' ? <Text className="text-body text-label">{summary}</Text> : summary}</View>
        {meta === undefined ? null : typeof meta === 'string' ? <Text className="shrink-0 text-subhead text-label-2">{meta}</Text> : <View className="shrink-0">{meta}</View>}
        <Animated.View style={chevron}>
          <Icon name="chevron-down" size={18} color="label-3" />
        </Animated.View>
      </Press>
      <Animated.View
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        pointerEvents={open ? 'auto' : 'none'}
        className="overflow-hidden"
        style={frame}
      >
        <View className={`absolute inset-x-0 top-0 ${contentClassName}`} onLayout={(e: LayoutChangeEvent) => size.set(e.nativeEvent.layout.height)}>
          {children}
        </View>
      </Animated.View>
    </View>
  );
}
