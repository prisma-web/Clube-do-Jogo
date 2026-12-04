import { useCallback, useMemo } from 'react';
import { Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { DIARY_VISIBILITY_LABELS, countGames } from '@clube-do-jogo/domain';
import type { GameItem } from '@/components/GameCard';
import { GameCollection, GameViewToggle, useGameHandlers } from '@/components/GameCollection';
import { Screen } from '@/components/Screen';
import { WithTabBar } from '@/components/TabBar';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useGameActions } from '@/features/diary/game-actions-context';
import { useApp } from '@/state/app-provider';
import { useListDetail, useToggleListItem, type DiaryGame } from '@/state/diary-queries';
import { spacing, themedStyles, typography } from '@/theme';

export default function ListScreen() {
  return <WithTabBar><ListDetail /></WithTabBar>;
}

function ListDetail() {
  const styles = useStyles();
  const { onPress, onMenu } = useGameHandlers();
  const { openMenu } = useGameActions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const listId = String(id);
  const { userId } = useApp();
  const detail = useListDetail(listId);
  const remove = useToggleListItem();
  const { mutate: toggle } = remove;
  const ranked = detail.data?.list.ranked ?? false;
  const items = useMemo<GameItem[]>(
    () => detail.data?.items.map((item, index) => ({ game: item.game, note: item.note, rank: ranked ? index + 1 : null })) ?? [],
    [detail.data, ranked],
  );
  const ownMenu = useCallback((game: DiaryGame) => openMenu(game, {
    label: 'Tirar desta lista',
    icon: 'remove-circle-outline',
    onPress: () => toggle({ listId, gameId: game.id, add: false }),
  }), [listId, openMenu, toggle]);

  if (detail.isLoading) return <Screen edges={[]}><LoadingState label="Carregando lista…" /></Screen>;
  if (detail.isError) return <Screen edges={[]}><ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} /></Screen>;
  if (!detail.data) return <Screen edges={[]}><EmptyState icon="list-outline" title="Lista indisponível" /></Screen>;
  const { list, owner } = detail.data;
  const mine = list.owner_id === userId;

  return (
    <Screen scroll={false} edges={[]} contentContainerStyle={styles.noPad}>
      <Stack.Screen options={{ title: list.title }} />
      <GameCollection
        items={items}
        onPress={onPress}
        onMenu={mine ? ownMenu : onMenu}
        refreshing={detail.isRefetching}
        onRefresh={() => void detail.refetch()}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">{list.title}</Text>
            <View style={styles.metaRow}>
              <View style={styles.meta}>
                {owner && !mine ? <Text style={styles.metaText}>{owner.name}</Text> : null}
                <Text style={styles.metaText}>{countGames(items.length)}</Text>
                <Text style={styles.metaText}>{DIARY_VISIBILITY_LABELS[list.visibility]}</Text>
              </View>
              <GameViewToggle />
            </View>
            {list.description ? <Text style={styles.description}>{list.description}</Text> : null}
            {remove.error ? <Text style={styles.error}>{remove.error.message}</Text> : null}
          </View>
        }
        ListEmptyComponent={<EmptyState icon="list-outline" title="Lista vazia" description="Adicione jogos pelo botão de lista na ficha de cada um." />}
      />
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  noPad: { paddingHorizontal: 0, paddingTop: 0 },
  header: { paddingTop: spacing.lg, paddingBottom: spacing.md },
  title: { ...typography.h2, fontSize: 24, color: colors.foreground },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  meta: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
  metaText: { fontSize: 13, color: colors.zinc400 },
  description: { fontSize: 15, lineHeight: 21, color: colors.zinc300 },
  error: { color: colors.red300, fontSize: 13, marginTop: spacing.sm },
}));
