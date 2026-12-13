import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { timing } from '@/theme/motion';
import { Icon, Press, Text } from './base';

const collapsed = { height: 0, overflow: 'hidden' } as const;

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
  const [laidOut, setLaidOut] = useState(open);
  if (open && !laidOut) setLaidOut(true);
  if (!open && laidOut && reduced) setLaidOut(false);

  useEffect(() => {
    if (reduced) {
      progress.set(open ? 1 : 0);
      return;
    }
    if (open) progress.set(withTiming(1, timing.disclose));
    else progress.set(withTiming(0, timing.discloseOut, (finished) => finished && scheduleOnRN(setLaidOut, false)));
  }, [open, reduced, progress]);

  const frame = useAnimatedStyle(() => ({ opacity: progress.get(), transform: [{ translateY: interpolate(progress.get(), [0, 1], [-6, 0]) }] }));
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
      <View style={laidOut ? undefined : collapsed}>
        <Animated.View
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
          pointerEvents={open ? 'auto' : 'none'}
          className={contentClassName}
          style={frame}
        >
          {children}
        </Animated.View>
      </View>
    </View>
  );
}
