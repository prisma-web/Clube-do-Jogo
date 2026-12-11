import { useMemo } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { DIARY_PAGE_SIZE, fetchDiaryPage, fetchFavorites, fetchProfileStats, fetchShelves, type DiaryEntry, type DiaryGame, type DiaryPage, type FavoriteEntry, type ShelfEntry } from '@clube-do-jogo/data';
import { audienceCode, genreLabels, libraryEntries, type GameStatus, type ProfileAudience, type ProfileStats } from '@clube-do-jogo/domain';
import { gamePlatformIds } from '@clube-do-jogo/domain/catalog-taxonomy';
import { demoDiary, demoShelves } from './demo-diary';
import { demoFavoriteEntries } from './favorites';
import { keys } from './keys';
import { account, reader, useClientSession } from './session';

function withFacets(game: DiaryGame): DiaryGame {
  return { ...game, genres: genreLabels(game.genres), platform_ids: gamePlatformIds(game) };
}

export function useShelves(enabled = true) {
  const session = useClientSession();
  return useQuery<ShelfEntry[], Error>({
    queryKey: keys.shelves(session),
    enabled: enabled && session.ready && (!!session.userId || session.isDemo),
    queryFn: () => (session.isDemo ? Promise.resolve(demoShelves()) : fetchShelves(account(session), session.userId!)),
  });
}

export function useFavoriteGames(enabled = true) {
  const session = useClientSession();
  return useQuery<FavoriteEntry[], Error>({
    queryKey: keys.favorites(session),
    enabled: enabled && session.ready && (!!session.userId || session.isDemo),
    queryFn: () => (session.isDemo ? Promise.resolve(demoFavoriteEntries()) : fetchFavorites(account(session), session.userId!)),
  });
}

export interface GameMarks {
  status: ReadonlyMap<string, GameStatus>;
  favorites: ReadonlySet<string>;
}

const statusMaps = new WeakMap<readonly ShelfEntry[], ReadonlyMap<string, GameStatus>>();
const favoriteSets = new WeakMap<readonly FavoriteEntry[], ReadonlySet<string>>();
const noStatus: ReadonlyMap<string, GameStatus> = new Map();
const noFavorites: ReadonlySet<string> = new Set();

function statusMap(entries: readonly ShelfEntry[] | undefined) {
  if (!entries) return noStatus;
  let map = statusMaps.get(entries);
  if (!map) statusMaps.set(entries, (map = new Map(entries.map((entry) => [entry.game.id, entry.status]))));
  return map;
}

function favoriteSet(entries: readonly FavoriteEntry[] | undefined) {
  if (!entries) return noFavorites;
  let set = favoriteSets.get(entries);
  if (!set) favoriteSets.set(entries, (set = new Set(entries.map((entry) => entry.game.id))));
  return set;
}

export function useGameMarks(enabled = true): GameMarks {
  const shelves = useShelves(enabled);
  const favorites = useFavoriteGames(enabled);
  return useMemo(() => ({ status: statusMap(shelves.data), favorites: favoriteSet(favorites.data) }), [shelves.data, favorites.data]);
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

export function useProfileStats(userId: string | null, audience: ProfileAudience | null = null) {
  const session = useClientSession();
  return useQuery<ProfileStats, Error>({
    queryKey: [...keys.stats(session, userId ?? ''), audience ? audienceCode(audience) : 'live'],
    enabled: session.ready && !!userId,
    queryFn: () =>
      session.isDemo ? Promise.resolve({ user_id: userId!, visible: false }) : fetchProfileStats(reader(session), userId!, audience),
  });
}

export function useDiaryLogs(userId: string | null) {
  const session = useClientSession();
  const query = useInfiniteQuery<DiaryPage, Error, DiaryEntry[], readonly unknown[], number>({
    queryKey: keys.logs(session, userId ?? ''),
    enabled: session.ready && !!userId,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => (session.isDemo ? Promise.resolve(userId === session.userId ? demoDiary() : { entries: [], hasMore: false }) : fetchDiaryPage(account(session), userId!, { offset: pageParam, limit: DIARY_PAGE_SIZE })),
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
