import { useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { cycleGameName } from '@clube-do-jogo/domain';
import type { GameItem } from '@/components/GameCard';
import { GameCollection, GameViewToggle, useGameHandlers } from '@/components/GameCollection';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useClubCycles } from '@/state/club-queries';
import type { DiaryGame } from '@/state/diary-queries';
import { spacing, themedStyles } from '@/theme';

export default function PastCyclesScreen() {
  const styles = useStyles();
  const { push } = useRouter();
  const cycles = useClubCycles();
  const { onMenu } = useGameHandlers();
  const items = useMemo<GameItem[]>(() => (cycles.data?.cycles ?? []).filter(cycle => cycle.status === 'closed').map(cycle => ({
    key: cycle.month,
    game: { id: cycle.month, title: cycle.game?.title ?? 'Jogo removido do catálogo', image_url: cycle.game?.image_url ?? null },
    note: cycleGameName(cycle, { withYear: true }),
  })), [cycles.data]);
  const open = useCallback((game: DiaryGame) => push({ pathname: '/(app)/clube/ciclos/[month]', params: { month: game.id } }), [push]);
  const menu = useCallback((item: DiaryGame) => {
    const game = cycles.data?.cycles.find(cycle => cycle.month === item.id)?.game;
    if (game) onMenu(game);
  }, [cycles.data, onMenu]);
  return (
    <Screen scroll={false} edges={[]} contentContainerStyle={styles.noPad}>
      {cycles.isLoading ? (
        <LoadingState label="Carregando ciclos…" />
      ) : cycles.isError ? (
        <ErrorState message={cycles.error.message} onRetry={() => void cycles.refetch()} />
      ) : items.length ? (
        <GameCollection
          items={items}
          onPress={open}
          onMenu={menu}
          refreshing={cycles.isRefetching}
          onRefresh={() => void cycles.refetch()}
          ListHeaderComponent={<View style={styles.header}><GameViewToggle /></View>}
        />
      ) : (
        <EmptyState icon="time-outline" title="Nenhum ciclo encerrado" description="Quando o ciclo atual terminar, ele aparece aqui." />
      )}
    </Screen>
  );
}

const useStyles = themedStyles(() => ({
  noPad: { paddingHorizontal: 0, paddingTop: 0 },
  header: { alignItems: 'flex-end', paddingVertical: spacing.xs },
}));
