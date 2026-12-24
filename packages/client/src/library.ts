import { useMemo } from 'react';
import { queryOptions, useInfiniteQuery, useQuery, type QueryClient } from '@tanstack/react-query';
import { DIARY_PAGE_SIZE, fetchDiaryPage, fetchFavorites, fetchGameMarks, fetchProfileStats, fetchShelves, type DiaryEntry, type DiaryGame, type DiaryPage, type FavoriteEntry, type GameMarksSnapshot, type ShelfEntry } from '@clube-do-jogo/data';
import { audienceCode, genreLabels, libraryEntries, type GameRegistros, type GameStatus, type ProfileAudience, type ProfileStats } from '@clube-do-jogo/domain';
import { gamePlatformIds } from '@clube-do-jogo/domain/catalog-taxonomy';
import { demoDiary, demoFavoriteEntries, demoShelves } from './demo-diary';
import { keys } from './keys';
import { account, reader, useClientSession, type ClientSession } from './session';
import { readVisitorProfile } from './visitor-profile';

function withFacets(game: DiaryGame): DiaryGame {
  return { ...game, genres: genreLabels(game.genres), platform_ids: gamePlatformIds(game) };
}

function shelvesQuery(session: ClientSession, enabled: boolean) {
  return queryOptions<ShelfEntry[], Error>({
    queryKey: keys.shelves(session),
    enabled: enabled && session.ready && (!!session.userId || session.isDemo),
    queryFn: () => (session.isDemo ? Promise.resolve(demoShelves()) : fetchShelves(account(session), session.userId!)),
  });
}

export function useShelves(enabled = true) {
  return useQuery(shelvesQuery(useClientSession(), enabled));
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

export const MARKS_STALE_MS = 10 * 60_000;

function demoMarks(): GameMarksSnapshot {
  return { status: demoShelves().map((entry) => [entry.game.id, entry.status]), favorites: demoFavoriteEntries().map((entry) => entry.game.id) };
}

export function marksQuery(session: ClientSession, enabled = true) {
  return queryOptions<GameMarksSnapshot, Error>({
    queryKey: keys.marks(session),
    enabled: enabled && session.ready && (!!session.userId || session.isDemo),
    staleTime: MARKS_STALE_MS,
    queryFn: () => (session.isDemo ? Promise.resolve(demoMarks()) : fetchGameMarks(account(session), session.userId!)),
  });
}

const markMaps = new WeakMap<GameMarksSnapshot, GameMarks>();
const noMarks: GameMarks = { status: new Map(), favorites: new Set() };

export function gameMarksOf(snapshot: GameMarksSnapshot | undefined): GameMarks {
  if (!snapshot) return noMarks;
  let marks = markMaps.get(snapshot);
  if (!marks) markMaps.set(snapshot, (marks = { status: new Map(snapshot.status), favorites: new Set(snapshot.favorites) }));
  return marks;
}

export function useGameMarks(enabled = true): GameMarks {
  const marks = useQuery(marksQuery(useClientSession(), enabled));
  return gameMarksOf(marks.data);
}

export const selectShelfStatus =
  (gameId: string) =>
  (snapshot: GameMarksSnapshot): GameStatus | null =>
    gameMarksOf(snapshot).status.get(gameId) ?? null;

export function useShelfStatus(gameId: string, enabled = true): GameStatus | null {
  const session = useClientSession();
  const select = useMemo(() => selectShelfStatus(gameId), [gameId]);
  return useQuery({ ...marksQuery(session, enabled), select, refetchOnMount: false }).data ?? null;
}

export function cachedGameMarks(queryClient: QueryClient, session: ClientSession, gameId: string): { status: GameStatus | null; favorite: boolean } {
  const registros = queryClient.getQueryData<GameRegistros>(keys.registros(session, gameId));
  const favorite = queryClient.getQueryData<boolean>(keys.favorite(session, gameId));
  const marks = gameMarksOf(queryClient.getQueryData<GameMarksSnapshot>(keys.marks(session)));
  return {
    status: registros ? registros.status : (marks.status.get(gameId) ?? null),
    favorite: favorite ?? marks.favorites.has(gameId),
  };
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
    queryFn: async ({ client }) => {
      const unseen: ProfileStats = { user_id: userId!, visible: false };
      if (session.isDemo) return unseen;
      return session.userId ? fetchProfileStats(reader(session), userId!, audience) : ((await readVisitorProfile(client, session, userId!))?.stats ?? unseen);
    },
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
