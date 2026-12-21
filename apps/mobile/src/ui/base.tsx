import { createElement, useRef } from 'react';
import { Text as RNText, type TextProps as RNTextProps, type TextStyle, type ViewStyle } from 'react-native';
import { Touchable, type TouchableProps } from 'react-native-gesture-handler';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';
import { withUniwind } from 'uniwind';
import { useColor, useTint } from '@/theme';
import { fontFamily, useThemeTokens } from '@/theme/surfaces';
import { feedback, haptic } from './haptics';
import { iconNamed, type IconName } from './icons.gen';
import { openMenu, type MenuItems } from './overlayStore';

export { feedback, haptic };
export type { IconName };

export const MAX_FONT_SCALE = 1.3;

export interface TextProps extends RNTextProps {
  className?: string;
  color?: string;
  display?: boolean;
  heading?: 'heading' | 'subheading';
}

const CAPS = /(^|\s)(uppercase|tracking-)/;

export function Text(props: TextProps) {
  if (props.heading) return <HeadingText {...props} />;
  return CAPS.test(props.className ?? '') ? <CapsText {...props} /> : <PlainText {...props} />;
}

function HeadingText({ heading, style, display, ...props }: TextProps) {
  const tokens = useThemeTokens();
  const level = heading ?? 'heading';
  const family = fontFamily(tokens(`${level}-font`));
  const weight = tokens(`${level}-weight`) as TextStyle['fontWeight'] | undefined;
  const themed = family || weight ? { ...(family ? { fontFamily: family } : null), ...(weight ? { fontWeight: weight } : null) } : null;
  return <PlainText {...props} display={display ?? !family} accessibilityRole={props.accessibilityRole ?? 'header'} style={themed ? [themed, style] : style} />;
}

function PlainText({ className = '', style, color, display, ...props }: TextProps) {
  return (
    <RNText
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      className={`ui-text ${display ? 'ui-display' : ''} ${className}`}
      style={[plain, color ? { color } : null, style]}
      {...props}
    />
  );
}

function CapsText({ style, ...props }: TextProps) {
  const family = fontFamily(useThemeTokens()('caps-font'));
  return <PlainText {...props} style={family ? [{ fontFamily: family }, style] : style} />;
}
const plain = { includeFontPadding: false } as const;

export function Icon({ name, size = 20, color = 'label', strokeWidth = 2, fill }: { name: IconName; size?: number; color?: string; strokeWidth?: number; fill?: boolean }) {
  const tint = useTint(color);
  return createElement(iconNamed(name), { size, color: tint, strokeWidth, fill: fill ? tint : 'none' });
}

const StyledTouchable = withUniwind(Touchable);
const MovingTouchable = withUniwind(Animated.createAnimatedComponent(Touchable)) as typeof StyledTouchable;

export interface PressProps extends Omit<TouchableProps, 'onPress' | 'onLongPress'> {
  className?: string;
  onPress?: () => void;
  onTapAt?: (x: number, y: number) => void;
  onLongPress?: () => void;
  menu?: MenuItems;
  menuOnTap?: boolean;
  menuAlign?: 'end';
  onMenuOpen?: (id: number | null) => void;
  feedback?: 'scale' | 'row' | 'none';
  label?: string;
  motion?: AnimatedStyle<ViewStyle>;
}

export function Press({ feedback = 'scale', label, motion, style, onPress, onTapAt, onLongPress, menu, menuOnTap, menuAlign, onMenuOpen, onLayout, ...props }: PressProps) {
  const ink = useColor('label');
  const size = useRef({ width: 0, height: 0 });
  const tap = !!menu && !!menuOnTap;
  const Surface = motion ? MovingTouchable : StyledTouchable;
  return (
    <Surface
      style={motion ? [style, motion as ViewStyle] : style}
      accessibilityRole="button"
      accessibilityLabel={label}
      delayLongPress={350}
      activeScale={feedback === 'scale' ? 0.96 : 1}
      underlayColor={feedback === 'row' ? ink : 'transparent'}
      activeUnderlayOpacity={feedback === 'row' ? 0.07 : 0}
      animationDuration={{ in: 60, out: 160 }}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        size.current = { width, height };
        onLayout?.(e);
      }}
      onPress={
        tap
          ? (e) => {
              const { width, height } = size.current;
              const at = { x: e.absoluteX - e.x, y: e.absoluteY - e.y };
              const id = openMenu(menuAlign ? { x: at.x + width - 60, y: at.y, width: 44, height } : { ...at, width, height }, menu);
              onMenuOpen?.(id);
            }
          : onPress &&
            ((e) => {
              onTapAt?.(e.absoluteX, e.absoluteY);
              onPress();
            })
      }
      onLongPress={
        menu && !tap
          ? (e) => {
              haptic.lift();
              const id = openMenu({ x: e.absoluteX - 20, y: e.absoluteY - 10, width: 40, height: 20 }, menu);
              onMenuOpen?.(id);
            }
          : onLongPress && (() => (haptic.lift(), onLongPress()))
      }
      {...props}
    />
  );
}
