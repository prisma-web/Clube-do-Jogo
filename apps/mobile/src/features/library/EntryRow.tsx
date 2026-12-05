import { memo } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { registroDateLabel, todayISO } from '@clube-do-jogo/domain';
import { GameListRow } from '@/components/GameListRow';
import { useGameActions } from '@/features/diary/game-actions-context';
import { Stars } from '@/features/diary/Rating';
import { entryDay } from '@/features/diary/registro-core';
import type { DiaryEntry } from '@/state/diary-queries';
import { spacing, themedStyles, useThemeColors } from '@/theme';

export const EntryRow = memo(function EntryRow({ entry, caption = 'weekday' }: { entry: DiaryEntry; caption?: 'weekday' | 'month' }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const actions = useGameActions();
  const day = entryDay(entry, caption);
  return (
    <GameListRow
      game={entry.game}
      onPress={game => actions.edit(game, entry)}
      onMenu={actions.openMenu}
      accessibilityLabel={`${entry.game.title}, ${registroDateLabel(entry, todayISO())}`}
      leading={
        <View style={styles.day}>
          <Text style={styles.dayNumber}>{day.number}</Text>
          <Text style={styles.dayCaption}>{day.caption}</Text>
        </View>
      }
      meta={
        <View style={styles.marks}>
          <Stars rating={entry.rating} size={12} />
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
