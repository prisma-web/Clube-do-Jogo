import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { cycleNextStep, cycleNextStepLabels } from '@clube-do-jogo/domain';
import { Button } from '@/components/Button';
import { useGameActions } from '@/features/diary/GameActions';
import { gameStatusMeta } from '@/features/diary/status-meta';
import { useGameDiary, useGameNotesCount, useSetGameStatus, type DiaryGame } from '@/state/diary-queries';
import { decorOutline, pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';

export function CycleActions({ game }: { game: DiaryGame }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const actions = useGameActions();
  const diary = useGameDiary(game.id);
  const notes = useGameNotesCount(game.id);
  const setStatus = useSetGameStatus();
  const status = diary.data?.status ?? null;
  const look = status ? gameStatusMeta(colors)[status] : null;
  const step = cycleNextStep(status, Boolean(diary.data?.logs.some(log => log.rating)));
  const starts = step === 'start' || step === 'resume';

  return (
    <View style={styles.actions}>
      <Button
        label={cycleNextStepLabels[step]}
        variant={step === 'done' ? 'secondary' : 'primary'}
        loading={diary.isLoading}
        onPress={() => (starts ? setStatus.mutate({ gameId: game.id, status: 'playing' }) : actions.openLog(game))}
      />
      <View style={styles.pair}>
        <Pressable
          onPress={() => actions.openStatus(game)}
          accessibilityRole="button"
          accessibilityLabel={`Status: ${look?.label ?? 'definir'}`}
          style={pressedStyle(styles.half)}
        >
          <Ionicons name={look?.icon ?? 'ellipse-outline'} size={18} color={look?.color ?? colors.zinc300} />
          <Text style={styles.label} numberOfLines={1}>{look?.label ?? 'Status'}</Text>
          <Ionicons name="chevron-expand" size={14} color={colors.zinc400} />
        </Pressable>
        <Pressable
          onPress={() => router.push({ pathname: '/(app)/anotacoes/[id]', params: { id: game.id, title: game.title } })}
          accessibilityRole="button"
          accessibilityLabel={notes.data ? `Suas anotações: ${notes.data}` : 'Suas anotações'}
          style={pressedStyle(styles.half)}
        >
          <Ionicons name="document-text-outline" size={18} color={colors.zinc300} />
          <Text style={styles.label} numberOfLines={1}>Anotações</Text>
          {notes.data ? <Text style={styles.count}>{notes.data}</Text> : null}
        </Pressable>
      </View>
      {setStatus.error ? <Text style={styles.error} accessibilityRole="alert">{setStatus.error.message}</Text> : null}
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  actions: { gap: spacing.sm },
  pair: { flexDirection: 'row', gap: spacing.sm },
  half: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairlineSoft,
    backgroundColor: colors.surfaceDeep,
    ...decorOutline(decor),
  },
  label: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: colors.foreground },
  count: { fontSize: 14, fontWeight: '700', color: colors.zinc400, fontVariant: ['tabular-nums'] },
  error: { fontSize: 13, color: colors.red300 },
}));
