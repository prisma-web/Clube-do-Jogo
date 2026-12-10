import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { withUniwind } from 'uniwind';
import { useDark, useRadius } from '@/theme';

const StyledGlass = withUniwind(GlassView);
const liquid = isLiquidGlassAvailable();

export function Glass({ children, className = '', style, radius }: { children?: ReactNode; className?: string; style?: StyleProp<ViewStyle>; radius?: number }) {
  const card = useRadius('card');
  const dark = useDark();
  const borderRadius = radius ?? card;
  if (liquid)
    return (
      <StyledGlass glassEffectStyle="regular" colorScheme={dark ? 'dark' : 'light'} className={className} style={[{ borderRadius, overflow: 'hidden' }, style]}>
        {children}
      </StyledGlass>
    );
  return (
    <View className={`overflow-hidden border-hairline border-glass-edge bg-glass ${className}`} style={[{ borderRadius }, style]}>
      {children}
    </View>
  );
}
