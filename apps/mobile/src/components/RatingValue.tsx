import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatAverageRating, formatRating, type RatingScale } from '@clube-do-jogo/domain';
import { spacing, themedStyles, useThemeColors } from '@/theme';
import { useRatingScale } from '@/hooks/use-rating-scale';

function ratingText(value: number, scale: RatingScale) {
  return Number.isInteger(value) ? formatRating(value, scale) : formatAverageRating(value, scale);
}

export function RatingValue({ value, size = 13 }: { value: number; size?: number }) {
  const [scale] = useRatingScale();
  const colors = useThemeColors();
  const styles = useStyles();
  const text = ratingText(value, scale);
  return (
    <View style={styles.row} accessible accessibilityRole="text" accessibilityLabel={`Nota ${text} de ${scale}`}>
      <Ionicons name="star" size={size} color={colors.amber400} />
      <Text style={[styles.text, { fontSize: size - 1 }]}>{text}</Text>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  text: { color: colors.amber300, fontWeight: '800' },
}));
