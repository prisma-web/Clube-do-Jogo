import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { timing } from '@/theme/motion';
import { Icon, Press, Text } from './base';
import { closePopover, menuBox, showPopover, updatePopover, type MenuItems, type PopoverSpec } from './overlayStore';

export interface PopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  content: ReactNode;
  align?: PopoverSpec['align'];
  label?: string;
  minWidth?: number;
  matchWidth?: boolean;
  children: ReactNode;
  className?: string;
}

export function Popover({ open, onOpenChange, content, align = 'start', label, minWidth, matchWidth, children, className = '' }: PopoverProps) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const shown = useRef<number | null>(null);
  const latest = useRef({ content, onOpenChange });
  useLayoutEffect(() => {
    latest.current = { content, onOpenChange };
    if (shown.current !== null) updatePopover(shown.current, { content });
  });
  useLayoutEffect(() => {
    if (!open) {
      if (shown.current !== null) closePopover(shown.current);
      shown.current = null;
      return;
    }
    ref.current?.measureInWindow((x, y, width, height) => {
      shown.current = showPopover({
        anchor: { x, y, width, height },
        content: latest.current.content,
        align,
        label,
        minWidth: Math.max(minWidth ?? 0, matchWidth ? width : 0),
        onClose: () => latest.current.onOpenChange(false),
      });
    });
  }, [open, align, label, minWidth, matchWidth]);
  useEffect(
    () => () => {
      if (shown.current !== null) closePopover(shown.current);
    },
    [],
  );
  return (
    <View ref={ref} collapsable={false} className={className}>
      {children}
    </View>
  );
}

export function useRotation(on: boolean) {
  const r = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    r.set(withTiming(on ? 1 : 0, timing.disclose));
  }, [on, r]);
  return useAnimatedStyle(() => ({ transform: [{ rotate: `${r.get() * 180}deg` }] }));
}

export interface TitleMenuProps {
  title: string;
  eyebrow?: ReactNode;
  leading?: ReactNode;
  badge?: ReactNode;
  large?: boolean;
  expanded?: boolean;
  onPress?: () => void;
  menu?: MenuItems;
}

export function TitleMenu({ title, eyebrow, leading, badge, large, expanded, onPress, menu }: TitleMenuProps) {
  const [mine, setMine] = useState<number | null>(null);
  const current = menuBox.useValue();
  const open = expanded ?? (mine !== null && current?.id === mine && current.open);
  const turn = useRotation(!!open);
  return (
    <Press
      feedback="none"
      accessibilityRole="button"
      accessibilityState={{ expanded: !!open }}
      label={title}
      onPress={onPress}
      menu={menu}
      menuOnTap={!!menu}
      onMenuOpen={setMine}
      className="-mx-2 min-h-11 min-w-0 max-w-full flex-row items-center gap-2 self-start rounded-control px-2"
    >
      {leading}
      <View className="min-w-0 shrink">
        {eyebrow ? typeof eyebrow === 'string' ? <Text className="text-caption font-medium text-label-2">{eyebrow}</Text> : eyebrow : null}
        <View className="min-w-0 flex-row items-center gap-1">
          <Text display numberOfLines={1} className={`shrink ${large ? 'text-large-title' : 'text-headline'}`}>
            {title}
          </Text>
          <Animated.View style={turn}>
            <Icon name="chevron-down" size={large ? 24 : 16} strokeWidth={2.6} color="accent-text" />
          </Animated.View>
        </View>
      </View>
      {badge}
    </Press>
  );
}
