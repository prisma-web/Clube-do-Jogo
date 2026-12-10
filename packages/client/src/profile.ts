import { useMemo } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import {
  DEFAULT_ACCOUNT_PREFERENCES,
  DEFAULT_SHOWCASE,
  DIARY_PAGE_SIZE,
  fetchAccountPreferences,
  fetchDiaryPage,
  fetchFavorites,
  fetchFollowGraph,
  fetchFollowPeople,
  fetchIsBlocked,
  fetchLists,
  fetchProfileShowcase,
  fetchProfileStats,
  fetchPublicProfile,
  fetchSharedClubs,
  removeFollower,
  removeFavorite,
  reportMember,
  saveBlock,
  saveFavoriteArrangement,
  saveFavoriteGenres,
  saveFollow,
  saveProfileTheme,
  type AccountPreferences,
  type DataSupabaseClient,
  type DiaryEntry,
  type DiaryPage,
  type FavoriteEntry,
  type FollowDirection,
  type FollowGraph,
  type FollowPeople,
  type ListSummary,
  type ProfilePatch,
  type ProfileShowcase,
  type PublicProfile,
} from '@clube-do-jogo/data';
import {
  arrangedFavorites,
  audienceCode,
  blockResultLabel,
  diaryErrorMessage,
  followerRemovedLabel,
  followResultLabel,
  followState,
  profileLabels,
  sortFavorites,
  type FollowState,
  type ProfileAudience,
  type Profile,
  type ProfileGenre,
  type ProfileStats,
  type ProfileWithGames,
  type ThemeId,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { account, useClientSession, type ClientSession } from './session';

type Scope = Pick<ClientSession, 'sessionEpoch' | 'userId' | 'isDemo'>;
const seen = (audience: ProfileAudience | null) => (audience ? audienceCode(audience) : 'live');

export const profileKeys = {
  card: (s: Scope, id: string) => [...keys.diary(s), 'public-profile', id] as const,
  stats: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'stats', id, seen(audience)] as const,
  logs: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'logs', id, seen(audience)] as const,
  lists: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'lists', id, seen(audience)] as const,
  favorites: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'favorites', id, seen(audience)] as const,
  showcase: (s: Scope, id: string) => [...keys.diary(s), 'showcase', id] as const,
  library: (s: Scope, id: string) => [...keys.diary(s), 'person-library', id] as const,
  people: (s: Scope, id: string, direction: FollowDirection) => [...keys.diary(s), 'people', direction, id] as const,
  graph: (s: Scope) => [...keys.diary(s), 'follow-graph'] as const,
  blocked: (s: Scope, id: string) => [...keys.diary(s), 'blocked', id] as const,
  sharedClubs: (s: Scope, id: string) => [...keys.diary(s), 'shared-clubs', id] as const,
};

function reader(session: ClientSession): DataSupabaseClient {
  const client = session.supabase();
  if (!client) throw new Error(profileLabels.loadFailedMessage);
  return client;
}

const live = (session: ClientSession) => session.ready && !session.isDemo;

export function usePublicProfile(profileId: string) {
  const session = useClientSession();
  return useQuery<PublicProfile | null, Error>({
    queryKey: profileKeys.card(session, profileId),
    enabled: live(session) && !!profileId,
    staleTime: 3_000,
    queryFn: () => fetchPublicProfile(reader(session), profileId),
  });
}

export function useProfileCard(profileId: string) {
  const session = useClientSession();
  return useQuery({
    queryKey: [...profileKeys.card(session, profileId), 'demo'],
    enabled: session.ready && session.isDemo && !!profileId,
    queryFn: () => session.dataClient.readProfile(profileId, true),
  });
}

export function useProfileStats(profileId: string | null, audience: ProfileAudience | null) {
  const session = useClientSession();
  return useQuery<ProfileStats, Error>({
    queryKey: profileKeys.stats(session, profileId ?? '', audience),
    enabled: session.ready && !!profileId,
    queryFn: () =>
      session.isDemo ? Promise.resolve({ user_id: profileId!, visible: false }) : fetchProfileStats(reader(session), profileId!, audience),
  });
}

export function useProfileDiary(profileId: string | null, audience: ProfileAudience | null) {
  const session = useClientSession();
  const query = useInfiniteQuery<DiaryPage, Error>({
    queryKey: profileKeys.logs(session, profileId ?? '', audience),
    enabled: session.ready && !!profileId,
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.hasMore ? pages.reduce((sum, page) => sum + page.entries.length, 0) : undefined),
    queryFn: ({ pageParam }) =>
      session.isDemo
        ? Promise.resolve({ entries: [], hasMore: false })
        : fetchDiaryPage(reader(session), profileId!, pageParam ? { offset: pageParam as number } : { limit: DIARY_PAGE_SIZE }, audience),
  });
  const data = useMemo<DiaryPage | undefined>(() => {
    const pages = query.data?.pages;
    if (!pages) return undefined;
    const known = new Set<string>();
    const entries: DiaryEntry[] = [];
    for (const page of pages) for (const entry of page.entries) if (!known.has(entry.id) && known.add(entry.id)) entries.push(entry);
    return { entries, hasMore: pages.at(-1)?.hasMore ?? false };
  }, [query.data]);
  return {
    data,
    error: query.error,
    refetch: query.refetch,
    loadingMore: query.isFetchingNextPage,
    async loadMore() {
      if (!query.hasNextPage || query.isFetchingNextPage) return;
      const result = await query.fetchNextPage();
      if (result.isFetchNextPageError) session.notify.show({ message: diaryErrorMessage(result.error, profileLabels.olderFailed), tone: 'error' });
    },
  };
}

export function useProfileLists(profileId: string | null, audience: ProfileAudience | null) {
  const session = useClientSession();
  return useQuery<ListSummary[], Error>({
    queryKey: profileKeys.lists(session, profileId ?? '', audience),
    enabled: session.ready && !!profileId,
    queryFn: () => (session.isDemo ? Promise.resolve([]) : fetchLists(reader(session), profileId!, audience)),
  });
}

export function useProfileFavorites(profileId: string | null, audience: ProfileAudience | null) {
  const session = useClientSession();
  return useQuery<FavoriteEntry[], Error>({
    queryKey: profileKeys.favorites(session, profileId ?? '', audience),
    enabled: session.ready && !!profileId,
    queryFn: () => (session.isDemo ? Promise.resolve([]) : fetchFavorites(reader(session), profileId!, audience)),
  });
}

export function useProfileShowcase(profileId: string) {
  const session = useClientSession();
  return useQuery<ProfileShowcase, Error>({
    queryKey: profileKeys.showcase(session, profileId),
    enabled: session.ready && !!profileId,
    queryFn: () => (session.isDemo ? Promise.resolve(DEFAULT_SHOWCASE) : fetchProfileShowcase(reader(session), profileId)),
  });
}

export function usePersonLibrary(profileId: string, enabled: boolean) {
  const session = useClientSession();
  return useQuery<ProfileWithGames, Error>({
    queryKey: profileKeys.library(session, profileId),
    enabled: session.ready && enabled && (!!session.userId || session.isDemo) && !!profileId,
    staleTime: 120_000,
    queryFn: () => session.dataClient.readLibrary({ profileId, userId: session.userId ?? '', isDemo: session.isDemo }),
  });
}

export function useFollowPeople(profileId: string, direction: FollowDirection) {
  const session = useClientSession();
  return useQuery<FollowPeople | null, Error>({
    queryKey: profileKeys.people(session, profileId, direction),
    enabled: session.ready && !!profileId,
    queryFn: () =>
      session.isDemo ? Promise.resolve({ people: [], total: 0, hidden: 0 }) : fetchFollowPeople(reader(session), profileId, direction),
  });
}

export function useFollowGraph() {
  const session = useClientSession();
  return useQuery<FollowGraph, Error>({
    queryKey: profileKeys.graph(session),
    enabled: session.ready && (!!session.userId || session.isDemo),
    staleTime: 60_000,
    queryFn: () =>
      session.isDemo ? Promise.resolve({ following: [], followers: [], requested: [] }) : fetchFollowGraph(account(session), session.userId!),
  });
}

export function useFollowState(personId: string, locked: boolean | undefined): FollowState | null {
  const graph = useFollowGraph().data;
  if (!graph) return null;
  return followState({ following: graph.following.includes(personId), requested: graph.requested.includes(personId), locked });
}

function patchStats(queryClient: QueryClient, prefix: QueryKey, update: (stats: Extract<ProfileStats, { visible: true }>) => ProfileStats) {
  queryClient.setQueriesData<ProfileStats>({ queryKey: prefix }, (stats) => (stats?.visible ? update(stats) : stats));
}

export function useFollowActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => {
    const me = session.userId;
    async function setFollow(person: { id: string; name?: string | null; locked?: boolean }, follow: boolean, { quiet }: { quiet?: boolean } = {}): Promise<boolean> {
      if (!me || person.id === me) return false;
      const { id, locked } = person;
      const apply = (next: FollowState): FollowState => {
        const following = next === 'following';
        let before: FollowState | null = null;
        queryClient.setQueryData<FollowGraph>(profileKeys.graph(session), (graph) => {
          if (!graph) return graph;
          before = followState({ following: graph.following.includes(id), requested: graph.requested.includes(id), locked });
          const place = (ids: string[], placed: boolean) => [...ids.filter((other) => other !== id), ...(placed ? [id] : [])];
          return { ...graph, following: place(graph.following, following), requested: place(graph.requested, next === 'requested') };
        });
        const step = following ? 1 : -1;
        patchStats(queryClient, [...keys.diary(session), 'stats', id], (stats) =>
          stats.is_following !== following ? { ...stats, is_following: following, followers: Math.max(0, stats.followers + step) } : stats,
        );
        if (before && (before === 'following') !== following)
          patchStats(queryClient, [...keys.diary(session), 'stats', me], (stats) => ({ ...stats, following: Math.max(0, stats.following + step) }));
        queryClient.setQueryData<PublicProfile | null>(profileKeys.card(session, id), (card) =>
          card?.profile_locked && !following ? { ...card, can_view: false } : card,
        );
        return before ?? next;
      };
      const closed = followState({ following: false, locked });
      const expected: FollowState = !follow ? closed : locked ? 'requested' : 'following';
      const before = apply(expected);
      let after: FollowState = expected;
      try {
        if (!session.isDemo) after = (await saveFollow(account(session), id, follow)) ?? closed;
      } catch (error) {
        apply(before);
        session.notify.show({ message: diaryErrorMessage(error), tone: 'error' });
        return false;
      }
      if (after !== expected) apply(after);
      if (!quiet || after === 'requested')
        session.notify.show({
          message: followResultLabel(before, after, person.name || 'esta pessoa'),
          undo: () => void setFollow(person, !follow, { quiet: true }),
        });
      if (!session.isDemo) {
        void queryClient.invalidateQueries({ queryKey: [...keys.diary(session), 'stats', id] });
        void queryClient.invalidateQueries({ queryKey: [...keys.diary(session), 'people'] });
        void queryClient.invalidateQueries({ queryKey: profileKeys.card(session, id) });
      }
      return true;
    }
    return { setFollow };
  }, [queryClient, session]);
}

export function useProfileBlocked(profileId: string) {
  const session = useClientSession();
  return useQuery<boolean, Error>({
    queryKey: profileKeys.blocked(session, profileId),
    enabled: live(session) && !!session.userId && !!profileId && profileId !== session.userId,
    queryFn: () => fetchIsBlocked(account(session), session.userId!, profileId),
  });
}

export function useSharedClubs(profileId: string, enabled: boolean) {
  const session = useClientSession();
  return useQuery<string[], Error>({
    queryKey: profileKeys.sharedClubs(session, profileId),
    enabled: live(session) && !!session.userId && enabled && !!profileId,
    queryFn: () => fetchSharedClubs(account(session), profileId),
  });
}

export function useProfileModeration(profileId: string, name: string) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(
    () => ({
      async setBlocked(next: boolean): Promise<boolean> {
        try {
          await saveBlock(account(session), session.userId!, profileId, next);
        } catch {
          session.notify.show({ message: next ? profileLabels.blockFailed : profileLabels.unblockFailed, tone: 'error' });
          return false;
        }
        queryClient.setQueryData(profileKeys.blocked(session, profileId), next);
        void queryClient.invalidateQueries({ queryKey: keys.blocked(session) });
        void queryClient.invalidateQueries({ queryKey: profileKeys.graph(session) });
        void queryClient.invalidateQueries({ queryKey: ['discovery'] });
        session.notify.show({ message: blockResultLabel(name, next) });
        return true;
      },
      async dismissFollower(): Promise<boolean> {
        try {
          await removeFollower(account(session), profileId);
        } catch {
          session.notify.show({ message: profileLabels.removeFailed, tone: 'error' });
          return false;
        }
        void queryClient.invalidateQueries({ queryKey: profileKeys.graph(session) });
        session.notify.show({ message: followerRemovedLabel(name) });
        return true;
      },
      async report(clubId: string, reason: string): Promise<boolean> {
        try {
          await reportMember(account(session), { clubId, userId: session.userId!, profileId, reason: reason.trim() });
        } catch {
          session.notify.show({ message: profileLabels.reportFailed, tone: 'error' });
          return false;
        }
        session.notify.show({ message: profileLabels.reportSent });
        return true;
      },
    }),
    [name, profileId, queryClient, session],
  );
}

export function useOwnShowcaseActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => {
    const me = session.userId;
    async function saveGenres(genres: ProfileGenre[]): Promise<boolean> {
      if (!me) return false;
      try {
        if (!session.isDemo) await saveFavoriteGenres(account(session), me, genres);
      } catch (error) {
        session.notify.show({ message: diaryErrorMessage(error, profileLabels.genresFailed), tone: 'error' });
        return false;
      }
      queryClient.setQueryData<ProfileShowcase>(profileKeys.showcase(session, me), (current) => ({ ...(current ?? DEFAULT_SHOWCASE), genres }));
      session.notify.show({ message: profileLabels.genresSaved });
      return true;
    }
    async function arrangeFavorites(next: readonly FavoriteEntry[], previous: readonly FavoriteEntry[], quiet = false): Promise<boolean> {
      if (!me) return false;
      const key = profileKeys.favorites(session, me, null);
      const idsOf = (entries: readonly FavoriteEntry[]) => entries.map((entry) => entry.game.id);
      const known = new Set(idsOf(previous));
      const added = next.filter((entry) => !known.has(entry.game.id));
      queryClient.setQueryData<FavoriteEntry[]>(key, sortFavorites(arrangedFavorites(next)));
      try {
        if (!session.isDemo)
          await saveFavoriteArrangement(account(session), me, {
            added: idsOf(added),
            shown: idsOf(next.filter((entry) => !entry.hidden)),
            hidden: idsOf(next.filter((entry) => entry.hidden)),
          });
      } catch (error) {
        queryClient.setQueryData<FavoriteEntry[]>(key, [...previous]);
        session.notify.show({ message: diaryErrorMessage(error), tone: 'error' });
        return false;
      }
      void queryClient.invalidateQueries({ queryKey: [...keys.diary(session), 'favorites'] });
      void queryClient.invalidateQueries({ queryKey: [...keys.diary(session), 'favorite'] });
      if (!quiet)
        session.notify.show({
          message: profileLabels.favoritesSaved,
          undo: () =>
            void (async () => {
              if (!(await arrangeFavorites(previous, next, true)) || session.isDemo) return;
              for (const entry of added) await removeFavorite(account(session), me, entry.game.id).catch(() => null);
              void queryClient.invalidateQueries({ queryKey: [...keys.diary(session), 'favorites'] });
            })(),
        });
      return true;
    }
    async function setTheme(theme: ThemeId | null, current: ThemeId | null): Promise<void> {
      if (!me || session.isDemo || theme === current) return;
      const key = profileKeys.card(session, me);
      const show = (value: string | null) => queryClient.setQueryData<PublicProfile | null>(key, (card) => (card ? { ...card, profile_theme: value } : card));
      show(theme);
      try {
        await saveProfileTheme(account(session), theme);
      } catch (error) {
        show(current);
        session.notify.show({ message: diaryErrorMessage(error, profileLabels.themeFailed), tone: 'error' });
      }
    }
    return { saveGenres, arrangeFavorites, setTheme };
  }, [queryClient, session]);
}

export function useOwnPrivacy(enabled: boolean) {
  const session = useClientSession();
  return useQuery<AccountPreferences, Error>({
    queryKey: [...keys.preferences(session), 'fresh'],
    enabled: session.ready && enabled && (!!session.userId || session.isDemo),
    staleTime: 0,
    queryFn: () => (session.isDemo ? Promise.resolve(DEFAULT_ACCOUNT_PREFERENCES) : fetchAccountPreferences(account(session), session.userId!)),
  });
}

export function useSaveProfile() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(
    () => async (patch: ProfilePatch): Promise<Profile> => {
      const saved = await session.dataClient.updateProfile({ userId: session.userId ?? '', isDemo: session.isDemo, patch });
      queryClient.setQueryData<PublicProfile | null>(profileKeys.card(session, saved.id), (card) => (card ? { ...card, ...patch } : card));
      void queryClient.invalidateQueries({ queryKey: profileKeys.card(session, saved.id) });
      return saved;
    },
    [queryClient, session],
  );
}
