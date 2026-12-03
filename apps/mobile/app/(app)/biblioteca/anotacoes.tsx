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

interface NotesSummary {
  count?: number;
  updatedAt: string;
}

function NotedGames() {
  const styles = useStyles();
  const router = useRouter();
  const noted = useNotedGames({ fresh: true });
  const [summaries, setSummaries] = useState<Record<string, NotesSummary>>({});
  const onRead = useCallback((gameId: string, summary: NotesSummary) => {
    setSummaries(current => ({ ...current, [gameId]: summary }));
  }, []);
  const games = useMemo(
    () => (noted.data ?? [])
      .map(({ game, count }) => ({ game, count: summaries[game.id]?.count ?? count, updatedAt: summaries[game.id]?.updatedAt ?? '' }))
      .filter(({ count }) => count > 0)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [noted.data, summaries],
  );
  const dated = (noted.data ?? []).every(({ game }) => game.id in summaries);
  const loading = useLoadingHold(noted.isLoading || !dated);
  const open = useCallback(
    (game: DiaryGame) => router.push({ pathname: '/(app)/anotacoes/[id]', params: { id: game.id, title: game.title } }),
    [router],
  );

  if (noted.isOffline) return <ErrorState message="Sem conexão. Conecte-se para ver suas anotações." onRetry={() => void noted.refetch()} />;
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
              note={[`${item.count} ${item.count === 1 ? 'anotação' : 'anotações'}`, item.updatedAt ? formatAgo(item.updatedAt) : null].filter(Boolean).join(', ')}
            />
          )}
        />
      )}
    </>
  );
}

function LatestNote({ gameId, onRead }: { gameId: string; onRead: (gameId: string, summary: NotesSummary) => void }) {
  const { data, isError, fetchStatus } = useNotes(gameId);
  const unavailable = isError || fetchStatus === 'paused';
  useEffect(() => {
    if (data) onRead(gameId, { count: data.length, updatedAt: data.reduce((last, note) => (note.updatedAt > last ? note.updatedAt : last), '') });
    else if (unavailable) onRead(gameId, { updatedAt: '' });
  }, [data, gameId, onRead, unavailable]);
  return null;
}

const useStyles = themedStyles(() => ({
  page: { paddingHorizontal: 0, paddingTop: 0 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 2 },
}));
