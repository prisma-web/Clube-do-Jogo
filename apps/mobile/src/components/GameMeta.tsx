import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { spacing, themedStyles, useThemeColors } from '@/theme';
import { RatingValue } from './RatingValue';

export function GameMeta({ year, rating, liked, note, noteLines = 1 }: {
  year?: number | null;
  rating?: number | null;
  liked?: boolean;
  note?: string | null;
  noteLines?: number;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  if (note) return <Text style={styles.text} numberOfLines={noteLines}>{note}</Text>;
  if (!year && !rating && !liked) return null;
  return (
    <View style={styles.row}>
      {year ? <Text style={styles.text}>{year}</Text> : null}
      {rating ? <RatingValue value={rating} size={13} /> : null}
      {liked ? <Ionicons name="heart" size={12} color={colors.pink400} accessibilityLabel="Curti" /> : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  text: { fontSize: 13, lineHeight: 17, color: colors.zinc400, fontVariant: ['tabular-nums'] },
}));
