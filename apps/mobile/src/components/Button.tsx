import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useUiSignal } from '@/features/themes/scene-context';
import { controlTextStyle, decorInk, decorInkText, decorOutline, decorSquare, radii, spacing, themedStyles, useThemeColors, type ThemeColors } from '@/theme';
import { themeFinishes } from '@/theme/finish';
import { useThemeId } from '@/theme/theme-context';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

function spinnerColor(variant: Variant, colors: ThemeColors): string {
  if (variant === 'secondary' || variant === 'ghost') return colors.violet300;
  return variant === 'danger' ? colors.white : colors.primaryOn;
}

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  accessibilityLabel?: string;
  style?: object;
};

export function ButtonPair({ negative, positive }: { negative: ButtonProps; positive: ButtonProps }) {
  return (
    <View style={pairStyles.row}>
      <Button variant="secondary" {...negative} style={pairStyles.item} />
      <Button {...positive} style={pairStyles.item} />
    </View>
  );
}

const pairStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  item: { flex: 1, paddingHorizontal: spacing.sm },
});

export function Button({ label, onPress, variant = 'primary', disabled, loading, icon, accessibilityLabel, style }: ButtonProps) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { secondaryButton } = themeFinishes[useThemeId()];
  const isDisabled = disabled || loading;
  const look = disabled && !loading && variant !== 'ghost' ? 'secondary' : variant;
  const playSignal = useUiSignal();
  return (
    <Pressable
      onPress={() => {
        playSignal('press');
        onPress();
      }}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: isDisabled }}
      style={({ pressed }) => [
        styles.base,
        styles[look],
        variant === 'secondary' && !isDisabled && secondaryButton,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={spinnerColor(variant, colors)} size="small" />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text style={[styles.label, styles[`${look}Label`]]} numberOfLines={2}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const useStyles = themedStyles((colors, shape) => ({
  base: {
    height: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { fontSize: 15, flexShrink: 1, textAlign: 'center', fontWeight: '700', ...controlTextStyle(shape.button, 14) },
  disabled: { opacity: 0.65 },
  pressed: { opacity: 0.85 },
  primary: { backgroundColor: colors.violet600, ...decorInk(shape.decor, 'control') },
  secondary: { backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline, ...decorOutline(shape.decor) },
  danger: { backgroundColor: colors.red600, ...decorSquare(shape.decor) },
  ghost: { backgroundColor: 'transparent' },
  primaryLabel: { color: colors.primaryOn, ...decorInkText(shape.decor) },
  secondaryLabel: { color: colors.zinc300 },
  dangerLabel: { color: colors.white },
  ghostLabel: { color: colors.violet300 },
}));
