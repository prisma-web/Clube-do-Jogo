import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { radii, spacing, themedStyles, useThemeColors } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

export function SheetRow({ icon, iconColor, label, detail, selected, onPress, disabled }: {
  icon: IconName;
  iconColor?: string;
  label: string;
  detail?: string;
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected), disabled: Boolean(disabled) }}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <Ionicons name={icon} size={20} color={iconColor || colors.zinc300} />
      <Text style={[styles.rowLabel, selected && styles.rowLabelOn]} numberOfLines={1}>{label}</Text>
      {detail ? <Text style={styles.rowDetail} numberOfLines={1}>{detail}</Text> : null}
      {selected ? <Ionicons name="checkmark" size={18} color={colors.violet300} /> : null}
    </Pressable>
  );
}

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.sm, borderRadius: radii.md },
  rowPressed: { backgroundColor: colors.surfaceSoft },
  rowLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.foreground },
  rowLabelOn: { color: colors.violet300, fontWeight: '800' },
  rowDetail: { fontSize: 13, color: colors.zinc400, maxWidth: '40%' },
}));
