import { useMemo } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { DIARY_PAGE_SIZE, fetchDiaryPage, fetchFavorites, fetchProfileStats, fetchShelves, type DiaryEntry, type DiaryGame, type DiaryPage, type FavoriteEntry, type ShelfEntry, type UserPlatform } from '@clube-do-jogo/data';
import { genreLabels, libraryEntries, type ProfileStats } from '@clube-do-jogo/domain';
import { gamePlatformIds } from '@clube-do-jogo/domain/catalog-taxonomy';
import { keys } from './keys';
import { account, useClientSession } from './session';

function withFacets(game: DiaryGame): DiaryGame {
  return { ...game, genres: genreLabels(game.genres), platform_ids: gamePlatformIds(game) };
}

export function useShelves(enabled = true) {
  const session = useClientSession();
  return useQuery<ShelfEntry[], Error>({
    queryKey: keys.shelves(session),
    enabled: enabled && session.ready && (!!session.userId || session.isDemo),
    queryFn: () => (session.isDemo ? Promise.resolve([]) : fetchShelves(account(session), session.userId!)),
  });
}

export function useFavoriteGames() {
  const session = useClientSession();
  return useQuery<FavoriteEntry[], Error>({
    queryKey: keys.favorites(session),
    enabled: session.ready && (!!session.userId || session.isDemo),
    queryFn: () => (session.isDemo ? Promise.resolve([]) : fetchFavorites(account(session), session.userId!)),
  });
}

export function useLibrary() {
  const shelves = useShelves();
  const favorites = useFavoriteGames();
  const entries = useMemo(() => (shelves.data ?? []).map((entry) => ({ ...entry, game: withFacets(entry.game) })), [shelves.data]);
  const favoriteIds = useMemo(() => new Set((favorites.data ?? []).map((entry) => entry.game.id)), [favorites.data]);
  const everything = useMemo(
    () =>
      libraryEntries<DiaryGame>(
        entries,
        (favorites.data ?? []).map((entry) => ({ ...entry, game: withFacets(entry.game) })),
      ),
    [entries, favorites.data],
  );
  return { shelves, favorites, entries, everything, favoriteIds };
}

export function useProfileStats(userId: string | null) {
  const session = useClientSession();
  return useQuery<ProfileStats, Error>({
    queryKey: keys.stats(session, userId ?? ''),
    enabled: session.ready && !!userId,
    queryFn: () => (session.isDemo ? Promise.resolve({ user_id: userId!, visible: false }) : fetchProfileStats(account(session), userId!)),
  });
}

export function useDiaryLogs(userId: string | null) {
  const session = useClientSession();
  const query = useInfiniteQuery<DiaryPage, Error, DiaryEntry[], readonly unknown[], number>({
    queryKey: keys.logs(session, userId ?? ''),
    enabled: session.ready && !!userId,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => (session.isDemo ? Promise.resolve({ entries: [], hasMore: false }) : fetchDiaryPage(account(session), userId!, { offset: pageParam, limit: DIARY_PAGE_SIZE })),
    getNextPageParam: (last, pages) => (last.hasMore ? pages.reduce((sum, page) => sum + page.entries.length, 0) : undefined),
    select: (data) => {
      const seen = new Set<string>();
      const entries: DiaryEntry[] = [];
      for (const entry of data.pages.flatMap((page) => page.entries)) {
        if (seen.has(entry.id)) continue;
        seen.add(entry.id);
        entries.push(entry);
      }
      return entries;
    },
  });
  return query;
}

export function useMyPlatforms() {
  const session = useClientSession();
  return useQuery<UserPlatform[], Error>({
    queryKey: keys.platforms(session),
    enabled: session.ready && (!!session.userId || session.isDemo),
    queryFn: () => session.dataClient.readUserPlatforms(session.userId ?? '', session.isDemo),
    staleTime: 300_000,
  });
}
