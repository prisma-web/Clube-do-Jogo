import { useCallback } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { CLUB_PROGRESS_LABELS, cycleGameName, progressSummary } from '@clube-do-jogo/domain';
import { Screen } from '@/components/Screen';
import { Avatar } from '@/components/Avatar';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { CycleHero } from '@/features/club/CycleHero';
import { Stars } from '@/features/diary/Stars';
import { PrivateNotes } from '@/features/notes/PrivateNotes';
import { Timeline } from '@/features/timeline/Timeline';
import { useApp } from '@/state/app-provider';
import { useClubCycles } from '@/state/club-queries';
import { useProgress } from '@/state/queries';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

/**
 * One past cycle of the club: its hero, the club's final progress, the archived conversation and the
 * notes shared when it closed (docs/phase3-redesign.md › 4). Everything here is read-only.
 */
export default function PastCycleScreen() {
  const styles = useStyles();
  const { month } = useLocalSearchParams<{ month: string }>();
  const { selectedMonth, setSelectedMonth } = useApp();
  const cycles = useClubCycles();
  const cycle = cycles.data?.cycles.find(item => item.month === month) ?? null;

  // The club's data hooks follow the browsed cycle; the club page puts the open one back on focus.
  useFocusEffect(useCallback(() => {
    if (month && selectedMonth !== month) setSelectedMonth(month);
  }, [month, selectedMonth, setSelectedMonth]));

  const title = cycle ? cycleGameName(cycle, { withYear: true }) : 'Ciclo';
  return (
    <Screen edges={[]} onRefresh={() => void cycles.refetch()} refreshing={cycles.isRefetching}>
      <Stack.Screen options={{ title }} />
      {cycles.isLoading || selectedMonth !== month ? (
        <LoadingState label="Carregando ciclo…" />
      ) : cycles.isError ? (
        <ErrorState message={cycles.error.message} onRetry={() => void cycles.refetch()} />
      ) : !cycle?.game ? (
        <EmptyState icon="time-outline" title="Ciclo não encontrado" />
      ) : (
        <PastCycle cycle={cycle} gameId={cycle.game.id} />
      )}
    </Screen>
  );
}

function PastCycle({ cycle, gameId }: { cycle: NonNullable<ReturnType<typeof useClubCycles>['data']>['cycles'][number]; gameId: string }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const progress = useProgress(gameId);
  const rows = progress.data?.map(row => ({ user_id: row.user_id, status: row.status, rating: row.rating, profile: row.profile }));
  return (
    <View style={styles.content}>
      <CycleHero game={cycle.game!} cycle={cycle} past rows={rows} />
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Progresso final do clube</Text>
        <View style={styles.card}>
          {rows?.length ? (
            <>
              {progressSummary(rows) ? <Text style={styles.footnote}>{progressSummary(rows)}</Text> : null}
              {rows.map((row, index) => (
                <Pressable
                  key={row.user_id}
                  onPress={() => router.push({ pathname: '/(app)/perfil/[id]', params: { id: row.user_id } })}
                  accessibilityRole="button"
                  style={[styles.row, index > 0 && styles.separated]}
                >
                  <Avatar uri={row.profile?.avatar_url} crop={row.profile?.avatar_crop} name={row.profile?.name} size={32} />
                  <Text style={styles.rowTitle} numberOfLines={1}>{row.profile?.name || 'Membro'}</Text>
                  {row.rating ? <Stars rating={Math.max(1, Math.round(Number(row.rating)))} size={11} /> : null}
                  <Text style={[styles.status, { color: row.status === 'finished' ? colors.emerald400 : row.status === 'started' ? colors.sky400 : colors.zinc500 }]}>
                    {CLUB_PROGRESS_LABELS[row.status]}
                  </Text>
                </Pressable>
              ))}
            </>
          ) : progress.isLoading ? (
            <LoadingState />
          ) : (
            <Text style={styles.muted}>Ninguém registrou o jogo neste ciclo.</Text>
          )}
        </View>
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Conversa</Text>
        <Timeline gameId={gameId} clubMonth={cycle.month} />
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Anotações compartilhadas</Text>
        <PrivateNotes gameId={gameId} snapshotMonth={cycle.month} />
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  content: { gap: spacing.xl },
  section: { gap: spacing.sm },
  sectionTitle: { ...typography.h3, fontSize: 18, color: colors.foreground },
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: spacing.md, gap: spacing.sm },
  footnote: { fontSize: 13, color: colors.zinc400 },
  muted: { fontSize: 14, color: colors.zinc500 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: spacing.sm },
  rowTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.foreground },
  status: { fontSize: 13, fontWeight: '700' },
}));
