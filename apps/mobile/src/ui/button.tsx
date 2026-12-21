import { useState, type ReactNode } from 'react';
import { ActivityIndicator, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { useColor, useRadius } from '@/theme';
import { emPixels, nativeShadow, useFill, useThemeShape, useThemeTokens, type Fill } from '@/theme/surfaces';
import { Icon, Press, Text, type IconName } from './base';
import type { MenuItems } from './overlayStore';
import { Paint } from './paint';
import { emitSparks } from './sparks';
import { useBrandButton } from './brand-button';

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
const sizes: Record<ButtonSize, { box: string; height: string; wrapped: string; text: string; icon: number }> = {
  sm: { box: 'gap-1.5 px-3.5', height: 'h-8', wrapped: 'min-h-8 py-1', text: 'text-subhead', icon: 15 },
  md: { box: 'gap-2 px-5', height: 'h-11', wrapped: 'min-h-11 py-2', text: 'text-body font-semibold', icon: 18 },
  lg: { box: 'gap-2 px-6', height: 'h-[3.25rem]', wrapped: 'min-h-[3.25rem] py-2', text: 'text-headline', icon: 20 },
};

export function useButtonFill(): { fill: Fill | undefined; ink: string } {
  return { fill: useFill('button-fill'), ink: useColor('button-ink') };
}

interface ButtonLook {
  fill?: Fill;
  ink?: string;
  style: ViewStyle | undefined;
  inner?: string;
  pressHandlers: { onPressIn?: () => void; onPressOut?: () => void };
}

function useButtonLook(look: ButtonVariant | IconLook, enabled: boolean): ButtonLook {
  const { buttons } = useThemeShape();
  const filled = useButtonFill();
  const [pressed, setPressed] = useState(false);
  const soft = look === 'gray' || look === 'tinted' || look === 'destructive' ? buttons[look] : null;
  const rest = look === 'filled' ? buttons.filled.shadow : soft && enabled ? soft.shadow : null;
  const down = look === 'filled' ? buttons.filled.pressShadow : soft && enabled ? soft.pressShadow : null;
  const depth = buttons.pressDepth && down && enabled ? buttons.pressDepth : 0;
  const { outer, inner } = nativeShadow(pressed && down ? down : rest);
  const style: ViewStyle | undefined = outer || depth ? { boxShadow: outer, top: pressed ? depth : 0 } : undefined;
  return {
    fill: look === 'filled' ? filled.fill : (soft?.paint ?? soft?.fill ?? undefined),
    ink: look === 'filled' ? filled.ink : (soft?.ink ?? undefined),
    style,
    inner,
    pressHandlers: depth ? { onPressIn: () => setPressed(true), onPressOut: () => setPressed(false) } : {},
  };
}

function ButtonFace({ fill, inner, radius }: { fill?: Fill; inner?: string; radius: number }) {
  return (
    <>
      {fill ? <Paint fill={fill} radius={radius} /> : null}
      {inner ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: radius, boxShadow: inner }} /> : null}
    </>
  );
}

export interface ButtonProps {
  title?: string;
  children?: ReactNode;
  icon?: IconName;
  iconAfter?: IconName;
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  grow?: number;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  onPress?: () => void;
  onFullCharge?: () => void;
  menu?: MenuItems;
  menuOnTap?: boolean;
  label?: string;
  textClassName?: string;
  wrap?: boolean;
  wrapTitle?: (title: ReactNode) => ReactNode;
}

export function Button({ title, children, icon, iconAfter, variant = 'filled', size = 'md', block, grow, loading, disabled, className = '', textClassName, wrap, wrapTitle, onPress, onFullCharge, menu, menuOnTap, label }: ButtonProps) {
  const look = disabled && !loading && variant !== 'plain' ? 'gray' : variant;
  const face = useButtonLook(look, !disabled);
  const radius = useRadius('button');
  const color = useColor(ink[look]);
  const tint = face.ink ?? color;
  const s = sizes[size];
  const token = useThemeTokens();
  const brand = useBrandButton(variant === 'filled', look === 'filled' && !menu && !disabled && !loading && !!onPress, radius);
  const press = {
    onPressIn: () => {
      face.pressHandlers.onPressIn?.();
      if (brand.enabled) brand.onPressIn();
    },
    onPressOut: () => {
      face.pressHandlers.onPressOut?.();
      if (brand.enabled) brand.onPressOut();
    },
    onLayout: variant === 'filled' ? (e: LayoutChangeEvent) => brand.onLayout(e.nativeEvent.layout.width, e.nativeEvent.layout.height) : undefined,
  };
  const caps = token('control-case') === 'uppercase' ? { textTransform: 'uppercase' as const, letterSpacing: emPixels(token('control-tracking'), 17) } : null;
  const text = title ? (
    <Text numberOfLines={wrap ? 2 : 1} className={`${textClassName ?? `${s.text} ${size === 'sm' ? 'font-medium' : ''}`} ${wrap ? 'shrink text-center' : ''}`} style={[{ color: tint }, caps]}>
      {title}
    </Text>
  ) : null;
  return (
    <Press
      label={label ?? title}
      onPress={
        disabled || loading || !onPress
          ? undefined
          : brand.enabled
            ? () => {
                const full = brand.strike();
                if (full && onFullCharge) onFullCharge();
                else onPress();
              }
            : onPress
      }
      motion={variant === 'filled' ? brand.motion : undefined}
      onTapAt={look === 'filled' ? emitSparks : undefined}
      menu={menu}
      menuOnTap={menuOnTap}
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      className={`flex-row items-center justify-center rounded-button ${face.fill ? '' : box[look]} ${grow && size !== 'sm' ? 'gap-1.5 px-3' : s.box} ${wrap ? s.wrapped : s.height} ${block ? 'self-stretch' : ''} ${disabled ? 'opacity-70' : ''} ${className}`}
      style={[face.style, grow ? { flexGrow: grow, flexShrink: 1, flexBasis: 'auto' } : null]}
      {...press}
      {...(brand.enabled ? { activeScale: 1 } : null)}
    >
      <ButtonFace fill={face.fill} inner={face.inner} radius={radius} />
      {brand.layer}
      {loading ? <ActivityIndicator size="small" color={tint} /> : icon ? <Icon name={icon} size={s.icon} color={tint} /> : null}
      {wrapTitle ? wrapTitle(text) : text}
      {iconAfter ? <Icon name={iconAfter} size={s.icon} color={tint} /> : null}
      {children}
    </Press>
  );
}

export type IconLook = 'gray' | 'plain' | 'tinted' | 'glass' | 'filled';

export function IconButton({ icon, label, variant = 'gray', size = 'md', onPress, disabled, menu, menuOnTap, className = '', fill: solid }: { icon: IconName; label: string; variant?: IconLook; size?: 'sm' | 'md'; onPress?: () => void; disabled?: boolean; menu?: MenuItems; menuOnTap?: boolean; className?: string; fill?: boolean }) {
  const look = disabled && variant === 'filled' ? 'gray' : variant;
  const face = useButtonLook(look === 'filled' ? look : 'plain', !disabled);
  const radius = useRadius('button');
  const tone = look === 'gray' || look === 'plain' ? 'label-2' : look === 'tinted' ? 'accent-text' : look === 'glass' ? 'label' : 'accent-fg';
  const color = useColor(tone);
  const tint = face.ink ?? color;
  const bg = { gray: 'bg-fill-3', plain: '', tinted: 'bg-accent-soft', glass: 'bg-glass border-hairline border-glass-edge', filled: 'bg-accent' }[look];
  return (
    <Press
      label={label}
      onPress={disabled ? undefined : onPress}
      menu={menu}
      menuOnTap={menuOnTap}
      disabled={disabled}
      hitSlop={size === 'sm' ? 6 : 0}
      className={`items-center justify-center rounded-button ${size === 'sm' ? 'size-8' : 'size-11'} ${face.fill ? '' : bg} ${disabled ? 'opacity-70' : ''} ${className}`}
      style={face.style}
      {...face.pressHandlers}
    >
      <ButtonFace fill={face.fill} inner={face.inner} radius={radius} />
      <Icon name={icon} size={size === 'sm' ? 16 : 20} color={tint} fill={solid} />
    </Press>
  );
}

export function ButtonRow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <View className={`flex-row gap-2 ${className}`}>{children}</View>;
}
