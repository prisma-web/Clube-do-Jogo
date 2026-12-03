import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { formatAgo } from '@clube-do-jogo/domain';
import { GameListRow } from '@/components/GameListRow';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useNotedGames } from '@/features/library/use-noted-games';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useApp } from '@/state/app-provider';
import { useNotes } from '@/state/discussion-queries';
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
  const noted = useNotedGames({ fresh: true });
  const [latest, setLatest] = useState<Record<string, string>>({});
  const onRead = useCallback((gameId: string, updatedAt: string) => {
    setLatest(current => (current[gameId] === updatedAt ? current : { ...current, [gameId]: updatedAt }));
  }, []);
  const games = useMemo(
    () => [...(noted.data ?? [])].sort((a, b) => (latest[b.game.id] ?? '').localeCompare(latest[a.game.id] ?? '')),
    [latest, noted.data],
  );
  const dated = games.every(({ game }) => game.id in latest);
  const loading = useLoadingHold(noted.isLoading || !dated);
  const open = useCallback(
    (game: DiaryGame) => router.push({ pathname: '/(app)/anotacoes/[id]', params: { id: game.id, title: game.title } }),
    [router],
  );

  if (noted.error && !noted.data) return <ErrorState message={noted.error.message} onRetry={() => void noted.refetch()} />;
  return (
    <>
      {noted.data?.map(({ game }) => <LatestNote key={game.id} gameId={game.id} onRead={onRead} />)}
      {loading.hold ? <LoadingState label="Carregando anotações…" visible={loading.visible} /> : (
        <FlatList
          data={games}
          keyExtractor={item => item.game.id}
          contentContainerStyle={styles.content}
          refreshing={noted.isRefetching}
          onRefresh={() => void noted.refetch()}
          ListEmptyComponent={<EmptyState icon="document-text-outline" title="Nenhuma anotação" description="Abra um jogo e toque em Anotações para escrever a primeira." />}
          renderItem={({ item }) => (
            <GameListRow
              game={item.game}
              onPress={open}
              note={[`${item.count} ${item.count === 1 ? 'anotação' : 'anotações'}`, latest[item.game.id] ? formatAgo(latest[item.game.id]) : null].filter(Boolean).join(', ')}
            />
          )}
        />
      )}
    </>
  );
}

function LatestNote({ gameId, onRead }: { gameId: string; onRead: (gameId: string, updatedAt: string) => void }) {
  const notes = useNotes(gameId);
  const { data, isError } = notes;
  useEffect(() => {
    if (data) onRead(gameId, data.reduce((last, note) => (note.updatedAt > last ? note.updatedAt : last), ''));
    else if (isError) onRead(gameId, '');
  }, [data, gameId, isError, onRead]);
  return null;
}

const useStyles = themedStyles(() => ({
  page: { paddingHorizontal: 0, paddingTop: 0 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 2 },
}));
