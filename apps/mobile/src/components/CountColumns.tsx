import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { themedStyles } from '@/theme';

export type Count = { key: string; value: string; label: string };

export function CountColumns({ counts, accessibilityLabel, style }: {
  counts: readonly Count[];
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.row, style]} accessibilityLabel={accessibilityLabel}>
      {counts.map(({ key, value, label }) => (
        <View key={key} style={styles.count} accessible accessibilityLabel={`${value} ${label}`}>
          <Text style={styles.value} numberOfLines={1}>{value}</Text>
          <Text style={styles.label} numberOfLines={1}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', justifyContent: 'center', minHeight: 48 },
  count: { flex: 1, maxWidth: 128, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 1 },
  value: { fontSize: 18, fontWeight: '800', color: colors.foreground, fontVariant: ['tabular-nums'] },
  label: { fontSize: 13, color: colors.zinc400 },
}));
