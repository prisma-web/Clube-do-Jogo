import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { registroDateLabel, spokenRating, todayISO, type GameLog } from '@clube-do-jogo/domain';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { pressedStyle, spacing, themedStyles, useThemeColors } from '@/theme';
import { Stars } from './Rating';
import { registroDetail } from './registro-core';

export function RegistroRow({ registro, separated, onPress }: { registro: GameLog; separated?: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const [scale] = useRatingScale();
  const date = registroDateLabel(registro, todayISO());
  const detail = registroDetail(registro);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[date, detail, registro.rating && spokenRating(registro.rating, scale)].filter(Boolean).join(', ')}
      style={pressedStyle(styles.row, separated && styles.separated)}
    >
      <View style={styles.text}>
        <Text style={styles.date} numberOfLines={1}>{date}</Text>
        {detail ? <Text style={styles.detail} numberOfLines={1}>{detail}</Text> : null}
      </View>
      <Stars rating={registro.rating} />
      <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
    </Pressable>
  );
}

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline },
  text: { flex: 1, minWidth: 0, gap: 2 },
  date: { fontSize: 15, fontWeight: '600', color: colors.foreground },
  detail: { fontSize: 13, color: colors.zinc400 },
}));
