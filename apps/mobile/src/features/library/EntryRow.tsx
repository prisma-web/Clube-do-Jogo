import { memo } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isUndated, parseDay, registroLabels } from '@clube-do-jogo/domain';
import { GameListRow } from '@/components/GameListRow';
import { useGameActions } from '@/features/diary/GameActions';
import { Stars } from '@/features/diary/Stars';
import type { DiaryEntry } from '@/state/diary-queries';
import { spacing, themedStyles, useThemeColors } from '@/theme';

const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const shortMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' });

export const EntryRow = memo(function EntryRow({ entry, caption = 'weekday' }: { entry: DiaryEntry; caption?: 'weekday' | 'month' }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const actions = useGameActions();
  const day = parseDay(entry.played_on);
  const undated = isUndated(entry);
  return (
    <GameListRow
      game={entry.game}
      onPress={game => actions.openLog(game, entry)}
      onMenu={actions.openMenu}
      accessibilityLabel={`${entry.game.title}, ${undated ? registroLabels.undated : `${day.getDate()} ${shortMonth.format(day)}`}`}
      leading={
        <View style={styles.day}>
          <Text style={styles.dayNumber}>{undated ? '–' : day.getDate()}</Text>
          <Text style={styles.dayCaption}>{undated ? '' : (caption === 'month' ? shortMonth : weekday).format(day).replace('.', '')}</Text>
        </View>
      }
      meta={
        <View style={styles.marks}>
          <Stars rating={entry.rating} size={12} />
          {entry.liked ? <Ionicons name="heart" size={12} color={colors.pink400} accessibilityLabel="Curti" /> : null}
          {entry.replay ? <Ionicons name="repeat" size={13} color={colors.zinc400} accessibilityLabel="Rejogando" /> : null}
          {entry.review ? <Ionicons name="reader-outline" size={13} color={colors.zinc400} accessibilityLabel="Com resenha" /> : null}
        </View>
      }
    />
  );
});

const useStyles = themedStyles(colors => ({
  day: { width: 34, alignItems: 'center' },
  dayNumber: { fontSize: 20, fontWeight: '800', color: colors.foreground, fontVariant: ['tabular-nums'] },
  dayCaption: { fontSize: 11, color: colors.zinc500 },
  marks: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 14 },
}));
