import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from '@/state/app-provider';
import { fetchGameNotesCount } from '@/state/diary-data';
import { useDiaryLogs, useFavorites, useShelves, type DiaryGame } from '@/state/diary-queries';

const PARALLEL_READS = 8;

export interface NotedGame {
  game: DiaryGame;
  count: number;
}

export function useNotedGames({ fresh = false }: { fresh?: boolean } = {}) {
  const { ready, userId, isDemo, sessionEpoch } = useAppInternal();
  const shelves = useShelves();
  const favorites = useFavorites();
  const logs = useDiaryLogs();
  const games = useMemo(() => {
    const entries = [...(shelves.data ?? []), ...(favorites.data ?? []), ...(logs.data?.pages.flatMap(page => page.entries) ?? [])];
    return new Map(entries.map(({ game }) => [game.id, game]));
  }, [favorites.data, logs.data, shelves.data]);
  const ids = useMemo(() => [...games.keys()].sort(), [games]);
  const loaded = !shelves.isLoading && !favorites.isLoading && !logs.isLoading;

  const counts = useQuery<Array<{ id: string; count: number }>, Error>({
    queryKey: ['noted-games', sessionEpoch, userId, ids],
    enabled: ready && Boolean(userId) && !isDemo && loaded,
    staleTime: 30 * 60_000,
    refetchOnMount: fresh ? 'always' : true,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const client = getMobileSupabaseClient();
      if (!client || !userId) throw new Error('Entre na sua conta para continuar.');
      const found: Array<{ id: string; count: number }> = [];
      for (let start = 0; start < ids.length; start += PARALLEL_READS) {
        const batch = ids.slice(start, start + PARALLEL_READS);
        const totals = await Promise.all(batch.map(id => fetchGameNotesCount(client, userId, id)));
        batch.forEach((id, index) => { if (totals[index]) found.push({ id, count: totals[index] }); });
      }
      return found;
    },
  });

  const data = useMemo<NotedGame[] | undefined>(
    () => counts.data?.flatMap(({ id, count }) => {
      const game = games.get(id);
      return game ? [{ game, count }] : [];
    }),
    [counts.data, games],
  );
  return {
    data,
    error: counts.error ?? shelves.error,
    isLoading: !loaded || counts.isLoading,
    isOffline: !data && [shelves, favorites, logs, counts].some(query => query.fetchStatus === 'paused'),
    isRefetching: counts.isRefetching,
    refetch: counts.refetch,
  };
}
