import { useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { isFinishedStatus } from '@clube-do-jogo/domain';
import { PUBLIC_LOGS_PAGE_SIZE, fetchPublicLogs } from '@clube-do-jogo/data';
import { getMobileSupabaseClient } from '@/platform';
import { useApp } from '@/state/app-provider';
import type { DiaryEntry } from '@/state/diary-queries';

function readPublicLogs(userId: string, own: boolean, reviews: boolean, offset: number) {
  const client = getMobileSupabaseClient();
  if (!client) throw new Error('Entre na sua conta para continuar.');
  return fetchPublicLogs(client, { userId, own, reviews, offset });
}

function usePublicLogs(userId: string, reviews: boolean) {
  const { ready, userId: viewerId, isDemo } = useApp();
  return useInfiniteQuery({
    queryKey: ['diary', 'public-logs', viewerId, userId, reviews],
    enabled: ready && Boolean(viewerId) && !isDemo,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => readPublicLogs(userId, userId === viewerId, reviews, pageParam),
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length * PUBLIC_LOGS_PAGE_SIZE : undefined),
  });
}

type PublicLog = Awaited<ReturnType<typeof readPublicLogs>>['entries'][number];

function latestPerGame(entries: readonly PublicLog[]): DiaryEntry[] {
  const seen = new Map<string, DiaryEntry>();
  for (const entry of entries) {
    const latest = entry.game && seen.get(entry.game.id);
    if (latest) latest.rating ??= entry.rating;
    else if (entry.game) seen.set(entry.game.id, { ...entry, game: entry.game });
  }
  return [...seen.values()];
}

export function useRecentGames(userId: string) {
  const query = usePublicLogs(userId, false);
  const games = useMemo(
    () => latestPerGame(query.data?.pages.flatMap(page => page.entries) ?? []).map(({ game, rating }) => ({ game, rating })),
    [query.data],
  );
  return { query, games };
}

export function useFinishedGames(userId: string) {
  const { data } = usePublicLogs(userId, false);
  return useMemo(
    () => latestPerGame((data?.pages.flatMap(page => page.entries) ?? []).filter(entry => isFinishedStatus(entry.status_after))).map(entry => entry.game),
    [data],
  );
}

export function useReviews(userId: string) {
  const query = usePublicLogs(userId, true);
  const reviews = useMemo(
    () => (query.data?.pages.flatMap(page => page.entries) ?? []).filter((entry): entry is DiaryEntry & typeof entry => Boolean(entry.game)),
    [query.data],
  );
  return { query, reviews };
}
