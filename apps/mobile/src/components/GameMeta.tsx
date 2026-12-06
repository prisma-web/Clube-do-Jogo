import { Text, View } from 'react-native';
import { spacing, themedStyles } from '@/theme';
import { RatingValue } from './RatingValue';

export function GameMeta({ year, rating, note, noteLines = 1 }: {
  year?: number | null;
  rating?: number | null;
  note?: string | null;
  noteLines?: number;
}) {
  const styles = useStyles();
  if (note) return <Text style={styles.text} numberOfLines={noteLines}>{note}</Text>;
  if (!year && !rating) return null;
  return (
    <View style={styles.row}>
      {year ? <Text style={styles.text}>{year}</Text> : null}
      {rating ? <RatingValue value={rating} size={13} /> : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  text: { fontSize: 13, lineHeight: 17, color: colors.zinc400, fontVariant: ['tabular-nums'] },
}));
