import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';

export function SettingsGroup({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.group}>{children}</View>;
}

export function SettingsRow({ icon, label, detail, danger, onPress, testID }: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  detail?: string;
  danger?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={pressedStyle(styles.row)}
      testID={testID}
    >
      <Ionicons name={icon} size={21} color={danger ? colors.red400 : colors.violet300} />
      <Text style={[styles.label, danger && styles.danger]} numberOfLines={1}>{label}</Text>
      {detail ? <Text style={styles.detail} numberOfLines={1}>{detail}</Text> : null}
      {danger ? null : <Ionicons name="chevron-forward" size={17} color={colors.zinc500} />}
    </Pressable>
  );
}

const useStyles = themedStyles(colors => ({
  group: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.lg },
  label: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.foreground },
  danger: { color: colors.red400 },
  detail: { maxWidth: '45%', fontSize: 14, color: colors.zinc400 },
}));
