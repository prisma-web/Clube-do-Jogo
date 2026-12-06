import { useCallback } from 'react';
import { FlatList } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { formatAgo } from '@clube-do-jogo/domain';
import { useGameHandlers } from '@/components/GameCollection';
import { GameListRow } from '@/components/GameListRow';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useNotedGames } from '@/features/library/use-noted-games';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useApp } from '@/state/app-provider';
import type { DiaryGame } from '@/state/diary-queries';
import { spacing, themedStyles } from '@/theme';

export default function NotesScreen() {
  const styles = useStyles();
  const { isDemo } = useApp();
  return (
    <Screen scroll={false} edges={[]} contentContainerStyle={styles.page}>
      <Stack.Screen options={{ title: 'Anotações' }} />
      {isDemo ? (
        <EmptyState icon="document-text-outline" title="Anotações indisponíveis na demonstração" description="Entre com uma conta para ver as suas." />
      ) : <NotedGames />}
    </Screen>
  );
}

function NotedGames() {
  const styles = useStyles();
  const router = useRouter();
  const noted = useNotedGames();
  const { onMenu } = useGameHandlers();
  const loading = useLoadingHold(noted.isLoading);
  const open = useCallback(
    (game: DiaryGame) => router.push({ pathname: '/(app)/anotacoes/[id]', params: { id: game.id, title: game.title } }),
    [router],
  );

  if (!noted.data && noted.fetchStatus === 'paused')
    return <ErrorState message="Sem conexão. Conecte-se para ver suas anotações." onRetry={() => void noted.refetch()} />;
  if (noted.error && !noted.data) return <ErrorState message={noted.error.message} onRetry={() => void noted.refetch()} />;
  if (loading.hold) return <LoadingState label="Carregando anotações…" visible={loading.visible} />;
  return (
    <FlatList
      data={noted.data}
      keyExtractor={item => item.game.id}
      contentContainerStyle={styles.content}
      refreshing={noted.isRefetching}
      onRefresh={() => void noted.refetch()}
      ListEmptyComponent={<EmptyState icon="document-text-outline" title="Nenhuma anotação" description="Abra um jogo e toque em Anotações para escrever a primeira." />}
      renderItem={({ item }) => (
        <GameListRow game={item.game} onPress={open} onMenu={onMenu} note={`${item.count} ${item.count === 1 ? 'anotação' : 'anotações'}, ${formatAgo(item.latest)}`} />
      )}
    />
  );
}

const useStyles = themedStyles(() => ({
  page: { paddingHorizontal: 0, paddingTop: 0 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 2 },
}));
