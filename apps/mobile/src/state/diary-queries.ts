import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { fetchProfileShowcase, saveFavoriteArrangement, saveProfileShowcase, type NotificationEntry, type ProfileShowcase } from '@clube-do-jogo/data';
import type { DiaryVisibility, FriendActivityPage, GameStatus, ProfileStats } from '@clube-do-jogo/domain';
import { getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from './app-provider';
import {
  createList,
  deleteListItem,
  deleteLog,
  diaryErrorMessage,
  fetchDiaryPage,
  fetchDiaryVisibility,
  fetchFavorites,
  fetchFriendActivity,
  fetchGameClubRelations,
  fetchGameDiary,
  fetchGameNotesCount,
  fetchIsFavorite,
  fetchListDetail,
  fetchListMemberships,
  fetchLists,
  fetchNotifications,
  fetchProfileStats,
  fetchShelves,
  insertListItem,
  insertLog,
  markNotificationsRead,
  saveFavorite,
  saveFollow,
  saveStatus,
  updateLog,
  type DiaryEntry,
  type DiaryGame,
  type DiaryPage,
  type FavoriteEntry,
  type GameClubRelation,
  type GameDiary,
  type ListDetail,
  type ListSummary,
  type LogInput,
  type ShelfEntry,
} from './diary-data';

export type { DiaryEntry, DiaryGame, FavoriteEntry, GameClubRelation, GameDiary, ListDetail, ListSummary, LogInput, ShelfEntry };

type Context = ReturnType<typeof useAppInternal>;

const DIARY = 'diary';

function diaryKey(context: Context, ...parts: unknown[]) {
  return [DIARY, context.sessionEpoch, context.userId, ...parts] as const;
}

function account() {
  const client = getMobileSupabaseClient();
  if (!client) throw new Error('Entre na sua conta para continuar.');
  return client;
}

function live(context: Context) {
  return context.ready && Boolean(context.userId) && !context.isDemo;
}

function me(context: Context) {
  if (!context.userId) throw new Error('Entre na sua conta para continuar.');
  return context.userId;
}

function refreshAfterWrite(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: [DIARY] });
  setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['progress'] }), 800);
}

export function useGameDiary(gameId: string | null | undefined) {
  const context = useAppInternal();
  return useQuery<GameDiary, Error>({
    queryKey: diaryKey(context, 'game', gameId),
    enabled: context.ready && Boolean(context.userId) && Boolean(gameId),
    queryFn: () => (context.isDemo ? { status: null, logs: [] } : fetchGameDiary(account(), me(context), gameId!)),
  });
}

export function useDiaryLogs(userId?: string) {
  const context = useAppInternal();
  const target = userId || context.userId;
  return useInfiniteQuery<DiaryPage, Error, InfiniteData<DiaryPage>, readonly unknown[], number>({
    queryKey: diaryKey(context, 'logs', target),
    enabled: live(context) && Boolean(target),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchDiaryPage(account(), target!, pageParam),
    getNextPageParam: (last, pages) => (last.hasMore ? pages.reduce((total, page) => total + page.entries.length, 0) : undefined),
  });
}

export function useShelves(userId?: string) {
  const context = useAppInternal();
  const target = userId || context.userId;
  return useQuery<ShelfEntry[], Error>({
    queryKey: diaryKey(context, 'shelves', target),
    enabled: live(context) && Boolean(target),
    queryFn: () => fetchShelves(account(), target!),
  });
}

export interface ShelfGameFacts {
  genres: string[] | null;
  platform_ids: number[] | null;
}

export function useShelfGameFacts() {
  const context = useAppInternal();
  return useQuery<Record<string, ShelfGameFacts>, Error>({
    queryKey: diaryKey(context, 'shelf-facts'),
    enabled: live(context),
    queryFn: async () => {
      const { data, error } = await account()
        .from('game_statuses')
        .select('game_id,game:games(genres,platform_ids)')
        .eq('user_id', me(context))
        .order('updated_at', { ascending: false })
        .limit(2000);
      if (error) throw new Error(diaryErrorMessage(error));
      const rows = (data || []) as unknown as Array<{ game_id: string; game: ShelfGameFacts | null }>;
      return Object.fromEntries(rows.flatMap(row => (row.game ? [[row.game_id, row.game]] : [])));
    },
  });
}

export function useFavorites(userId?: string) {
  const context = useAppInternal();
  const target = userId || context.userId;
  return useQuery<FavoriteEntry[], Error>({
    queryKey: diaryKey(context, 'favorites', target),
    enabled: live(context) && Boolean(target),
    queryFn: () => fetchFavorites(account(), target!),
  });
}

export function useProfileStats(userId?: string) {
  const context = useAppInternal();
  const target = userId || context.userId;
  return useQuery<ProfileStats, Error>({
    queryKey: diaryKey(context, 'stats', target),
    enabled: live(context) && Boolean(target),
    queryFn: () => fetchProfileStats(account(), target!),
  });
}

export function useLists(userId?: string) {
  const context = useAppInternal();
  const target = userId || context.userId;
  return useQuery<ListSummary[], Error>({
    queryKey: diaryKey(context, 'lists', target),
    enabled: live(context) && Boolean(target),
    queryFn: () => fetchLists(account(), target!),
  });
}

export function useGameNotesCount(gameId: string) {
  const context = useAppInternal();
  return useQuery<number, Error>({
    queryKey: diaryKey(context, 'notes-count', gameId),
    enabled: live(context) && Boolean(gameId),
    queryFn: () => fetchGameNotesCount(account(), me(context), gameId),
  });
}

export function useIsFavorite(gameId: string) {
  const context = useAppInternal();
  return useQuery<boolean, Error>({
    queryKey: diaryKey(context, 'favorite', gameId),
    enabled: live(context) && Boolean(gameId),
    queryFn: () => fetchIsFavorite(account(), me(context), gameId),
  });
}

export function useGameClubRelations(gameId: string) {
  const context = useAppInternal();
  return useQuery<GameClubRelation[], Error>({
    queryKey: diaryKey(context, 'game-clubs', gameId),
    enabled: live(context) && Boolean(gameId),
    queryFn: () => fetchGameClubRelations(account(), gameId),
  });
}

export function useListMemberships(gameId: string, enabled = true) {
  const context = useAppInternal();
  return useQuery<string[], Error>({
    queryKey: diaryKey(context, 'game-lists', gameId),
    enabled: enabled && live(context) && Boolean(gameId),
    queryFn: () => fetchListMemberships(account(), me(context), gameId),
  });
}

export function useDiaryVisibility() {
  const context = useAppInternal();
  return useQuery<DiaryVisibility, Error>({
    queryKey: diaryKey(context, 'visibility'),
    enabled: live(context),
    staleTime: 5 * 60_000,
    queryFn: () => fetchDiaryVisibility(account(), me(context)),
  });
}

export function useFriendActivity() {
  const context = useAppInternal();
  return useInfiniteQuery<FriendActivityPage, Error, InfiniteData<FriendActivityPage>, readonly unknown[], string | null>({
    queryKey: diaryKey(context, 'friends'),
    enabled: live(context),
    initialPageParam: null,
    queryFn: ({ pageParam }) => fetchFriendActivity(account(), pageParam),
    getNextPageParam: last => last.next_before ?? undefined,
  });
}

export function useNotifications() {
  const context = useAppInternal();
  return useQuery<NotificationEntry[], Error>({
    queryKey: ['notifications', context.sessionEpoch, context.userId],
    enabled: live(context),
    queryFn: () => fetchNotifications(account()),
  });
}

export function useMarkNotificationsRead() {
  const context = useAppInternal();
  return useMutation<void, Error, string[] | undefined>({
    mutationFn: ids => markNotificationsRead(account(), ids),
    onSuccess: () => void context.queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export type SaveLogVariables =
  | { kind: 'create'; game: DiaryGame; input: LogInput }
  | { kind: 'edit'; entry: { id: string; game_id: string }; input: LogInput };

export function useSaveLog() {
  const context = useAppInternal();
  return useMutation<void, Error, SaveLogVariables>({
    mutationFn: async variables => {
      if (context.isDemo) return;
      const supabase = account();
      if (variables.kind === 'create') {
        const now = new Date().toISOString();
        await insertLog(supabase, {
          id: randomUUID(),
          user_id: me(context),
          game_id: variables.game.id,
          created_at: now,
          ...variables.input,
        });
      } else {
        await updateLog(supabase, variables.entry.id, variables.input);
      }
    },
    onSuccess: () => refreshAfterWrite(context.queryClient),
  });
}

export function useDeleteLog() {
  const context = useAppInternal();
  return useMutation<void, Error, { id: string }>({
    mutationFn: async ({ id }) => {
      if (!context.isDemo) await deleteLog(account(), id);
    },
    onSuccess: () => refreshAfterWrite(context.queryClient),
  });
}

export function useSetGameStatus() {
  const context = useAppInternal();
  return useMutation<void, Error, { gameId: string; status: GameStatus | null }, { previous?: GameDiary }>({
    mutationFn: async ({ gameId, status }) => {
      if (!context.isDemo) await saveStatus(account(), me(context), gameId, status);
    },
    onMutate: async ({ gameId, status }) => {
      const key = diaryKey(context, 'game', gameId);
      await context.queryClient.cancelQueries({ queryKey: key });
      const previous = context.queryClient.getQueryData<GameDiary>(key);
      context.queryClient.setQueryData<GameDiary>(key, current => ({ logs: current?.logs ?? [], status }));
      return { previous };
    },
    onError: (_error, { gameId }, rollback) => {
      if (rollback?.previous) context.queryClient.setQueryData(diaryKey(context, 'game', gameId), rollback.previous);
    },
    onSettled: () => refreshAfterWrite(context.queryClient),
  });
}

export function useSetFavorite() {
  const context = useAppInternal();
  return useMutation<void, Error, { gameId: string; favorite: boolean }, { previous?: boolean }>({
    mutationFn: async ({ gameId, favorite }) => {
      if (!context.isDemo) await saveFavorite(account(), me(context), gameId, favorite);
    },
    onMutate: async ({ gameId, favorite }) => {
      const key = diaryKey(context, 'favorite', gameId);
      await context.queryClient.cancelQueries({ queryKey: key });
      const previous = context.queryClient.getQueryData<boolean>(key);
      context.queryClient.setQueryData(key, favorite);
      return { previous };
    },
    onError: (_error, { gameId }, rollback) => {
      context.queryClient.setQueryData(diaryKey(context, 'favorite', gameId), rollback?.previous ?? false);
    },
    onSettled: () => void context.queryClient.invalidateQueries({ queryKey: [DIARY] }),
  });
}

export function useToggleListItem() {
  const context = useAppInternal();
  return useMutation<void, Error, { listId: string; gameId: string; add: boolean }>({
    mutationFn: async ({ listId, gameId, add }) => {
      if (context.isDemo) return;
      if (add) await insertListItem(account(), listId, gameId);
      else await deleteListItem(account(), listId, gameId);
    },
    onSettled: () => void context.queryClient.invalidateQueries({ queryKey: [DIARY] }),
  });
}

export function useCreateList() {
  const context = useAppInternal();
  return useMutation<{ id: string }, Error, { title: string; visibility: DiaryVisibility }>({
    mutationFn: async ({ title, visibility }) => {
      if (context.isDemo) return { id: `demo-${Date.now()}` };
      return createList(account(), title, visibility);
    },
    onSuccess: () => void context.queryClient.invalidateQueries({ queryKey: [DIARY] }),
  });
}

export function useProfileShowcase(userId?: string) {
  const context = useAppInternal();
  const target = userId || context.userId;
  return useQuery<ProfileShowcase, Error>({
    queryKey: diaryKey(context, 'showcase', target),
    enabled: live(context) && Boolean(target),
    staleTime: 5 * 60_000,
    queryFn: () => fetchProfileShowcase(account(), target!),
  });
}

export function useSaveProfileShowcase() {
  const context = useAppInternal();
  return useMutation<void, Error, ProfileShowcase>({
    mutationFn: async showcase => {
      if (context.isDemo) return;
      await saveProfileShowcase(account(), me(context), showcase).catch((error: unknown) => {
        throw new Error(diaryErrorMessage(error));
      });
    },
    onSuccess: (_data, showcase) => {
      context.queryClient.setQueryData(diaryKey(context, 'showcase', me(context)), showcase);
    },
  });
}

export function useArrangeFavorites() {
  const context = useAppInternal();
  return useMutation<void, Error, { shown: string[]; hidden: string[] }>({
    mutationFn: arrangement =>
      saveFavoriteArrangement(account(), me(context), { added: [], ...arrangement }).catch((error: unknown) => {
        throw new Error(diaryErrorMessage(error));
      }),
    onSuccess: () => context.queryClient.invalidateQueries({ queryKey: diaryKey(context, 'favorites', me(context)) }),
  });
}

export function useFollow() {
  const context = useAppInternal();
  return useMutation<void, Error, { userId: string; follow: boolean }>({
    mutationFn: ({ userId, follow }) => saveFollow(account(), userId, follow),
    onSettled: () => void context.queryClient.invalidateQueries({ queryKey: [DIARY] }),
  });
}

export function useListDetail(listId: string) {
  const context = useAppInternal();
  return useQuery<ListDetail | null, Error>({
    queryKey: diaryKey(context, 'list', listId),
    enabled: live(context) && Boolean(listId),
    queryFn: () => fetchListDetail(account(), listId),
  });
}
