import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { CLUB_PROGRESS_LABELS, cycleGameName } from '@clube-do-jogo/domain';
import { Screen } from '@/components/Screen';
import { Avatar } from '@/components/Avatar';
import { SwipeTabs, type SwipeTabOption } from '@/components/SwipeTabs';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { CycleHero } from '@/features/club/CycleHero';
import { Stars } from '@/features/diary/Stars';
import { PrivateNotes } from '@/features/notes/PrivateNotes';
import { Timeline } from '@/features/timeline/Timeline';
import { useApp } from '@/state/app-provider';
import { useClubCycles } from '@/state/club-queries';
import { useProgress } from '@/state/queries';
import { radii, spacing, themedStyles, useThemeColors } from '@/theme';

type CycleTab = 'progresso' | 'conversa' | 'anotacoes';

const TABS: ReadonlyArray<SwipeTabOption<CycleTab>> = [
  { value: 'progresso', label: 'Progresso' },
  { value: 'conversa', label: 'Conversa' },
  { value: 'anotacoes', label: 'Anotações' },
];

export default function PastCycleScreen() {
  const { month } = useLocalSearchParams<{ month: string }>();
  const { selectedMonth, setSelectedMonth } = useApp();
  const cycles = useClubCycles();
  const cycle = cycles.data?.cycles.find(item => item.month === month) ?? null;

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
  const [tab, setTab] = useState<CycleTab>('progresso');
  const rows = progress.data?.map(row => ({ user_id: row.user_id, status: row.status, rating: row.rating, profile: row.profile }));
  return (
    <View style={styles.content}>
      <CycleHero game={cycle.game!} cycle={cycle} past rows={rows} />
      <View style={styles.tabs}>
        <SwipeTabs options={TABS} value={tab} onChange={setTab} accessibilityLabel="Seções do ciclo" style={styles.panels}>
          {item => item === 'conversa' ? (
            <Timeline gameId={gameId} clubMonth={cycle.month} />
          ) : item === 'anotacoes' ? (
            <PrivateNotes gameId={gameId} snapshotMonth={cycle.month} />
          ) : (
            <View style={styles.card}>
              {rows?.length ? (
                rows.map((row, index) => (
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
                ))
              ) : progress.isLoading ? (
                <LoadingState />
              ) : (
                <Text style={styles.muted}>Ninguém registrou o jogo neste ciclo.</Text>
              )}
            </View>
          )}
        </SwipeTabs>
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  content: { flexGrow: 1, gap: spacing.lg },
  tabs: { flexGrow: 1 },
  panels: { marginTop: spacing.lg },
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: spacing.md, gap: spacing.sm },
  muted: { fontSize: 14, color: colors.zinc500 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: spacing.sm },
  rowTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.foreground },
  status: { fontSize: 13, fontWeight: '700' },
}));
