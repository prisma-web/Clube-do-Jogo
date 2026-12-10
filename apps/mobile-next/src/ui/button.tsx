import type { ReactNode } from 'react';
import { ActivityIndicator, View, type ViewStyle } from 'react-native';
import { useColor, useGradient } from '@/theme';
import { Icon, Press, Text, type IconName } from './base';
import type { MenuItems } from './overlayStore';

export type ButtonVariant = 'filled' | 'tinted' | 'gray' | 'plain' | 'destructive' | 'glass';
export type ButtonSize = 'sm' | 'md' | 'lg';

const box: Record<ButtonVariant, string> = {
  filled: 'bg-accent',
  tinted: 'bg-accent-soft',
  gray: 'bg-fill-3',
  plain: '',
  destructive: 'bg-sys-red/15',
  glass: 'bg-glass border-hairline border-glass-edge',
};
const ink: Record<ButtonVariant, string> = {
  filled: 'accent-fg',
  tinted: 'accent-text',
  gray: 'label',
  plain: 'accent-text',
  destructive: 'sys-red',
  glass: 'label',
};
const sizes: Record<ButtonSize, { box: string; text: string; icon: number }> = {
  sm: { box: 'h-8 gap-1.5 px-3.5', text: 'text-subhead', icon: 15 },
  md: { box: 'h-11 gap-2 px-5', text: 'text-body font-semibold', icon: 18 },
  lg: { box: 'h-[3.25rem] gap-2 px-6', text: 'text-headline', icon: 20 },
};

export function useButtonFill(): { style: ViewStyle | undefined; ink: string } {
  const fill = useGradient('button-fill');
  const buttonInk = useColor('button-ink');
  const accentFg = useColor('accent-fg');
  return fill ? { style: { experimental_backgroundImage: fill }, ink: buttonInk } : { style: undefined, ink: accentFg };
}

export interface ButtonProps {
  title?: string;
  children?: ReactNode;
  icon?: IconName;
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  grow?: number;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  onPress?: () => void;
  menu?: MenuItems;
  menuOnTap?: boolean;
  label?: string;
  textClassName?: string;
}

export function Button({ title, children, icon, variant = 'filled', size = 'md', block, grow, loading, disabled, className = '', textClassName, onPress, menu, menuOnTap, label }: ButtonProps) {
  const look = disabled && !loading && variant !== 'plain' ? 'gray' : variant;
  const fill = useButtonFill();
  const filled = look === 'filled';
  const color = useColor(filled ? 'accent-fg' : ink[look]);
  const tint = filled ? fill.ink : color;
  const s = sizes[size];
  return (
    <Press
      label={label ?? title}
      onPress={disabled || loading ? undefined : onPress}
      menu={menu}
      menuOnTap={menuOnTap}
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      className={`flex-row items-center justify-center overflow-hidden rounded-button ${box[look]} ${s.box} ${block ? 'self-stretch' : ''} ${disabled ? 'opacity-70' : ''} ${className}`}
      style={[filled ? fill.style : null, grow ? { flexGrow: grow, flexShrink: 1, flexBasis: 'auto' } : null]}
    >
      {loading ? <ActivityIndicator size="small" color={tint} /> : icon ? <Icon name={icon} size={s.icon} color={tint} /> : null}
      {title ? (
        <Text numberOfLines={1} className={textClassName ?? `${s.text} ${size === 'sm' ? 'font-medium' : ''}`} style={{ color: tint }}>
          {title}
        </Text>
      ) : null}
      {children}
    </Press>
  );
}

export type IconLook = 'gray' | 'plain' | 'tinted' | 'glass' | 'filled';

export function IconButton({ icon, label, variant = 'gray', size = 'md', onPress, disabled, menu, menuOnTap, className = '', fill: solid }: { icon: IconName; label: string; variant?: IconLook; size?: 'sm' | 'md'; onPress?: () => void; disabled?: boolean; menu?: MenuItems; menuOnTap?: boolean; className?: string; fill?: boolean }) {
  const look = disabled && variant === 'filled' ? 'gray' : variant;
  const fill = useButtonFill();
  const tone = look === 'gray' || look === 'plain' ? 'label-2' : look === 'tinted' ? 'accent-text' : look === 'glass' ? 'label' : 'accent-fg';
  const color = useColor(tone);
  const tint = look === 'filled' ? fill.ink : color;
  const bg = { gray: 'bg-fill-3', plain: '', tinted: 'bg-accent-soft', glass: 'bg-glass border-hairline border-glass-edge', filled: 'bg-accent' }[look];
  return (
    <Press
      label={label}
      onPress={disabled ? undefined : onPress}
      menu={menu}
      menuOnTap={menuOnTap}
      disabled={disabled}
      hitSlop={size === 'sm' ? 6 : 0}
      className={`items-center justify-center overflow-hidden rounded-button ${size === 'sm' ? 'size-8' : 'size-11'} ${bg} ${disabled ? 'opacity-70' : ''} ${className}`}
      style={look === 'filled' ? fill.style : undefined}
    >
      <Icon name={icon} size={size === 'sm' ? 16 : 20} color={tint} fill={solid} />
    </Press>
  );
}

export function ButtonRow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <View className={`flex-row gap-2 ${className}`}>{children}</View>;
}
