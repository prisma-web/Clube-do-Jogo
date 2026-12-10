import { useMemo } from 'react';
import { queryOptions, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_ACCOUNT_PREFERENCES,
  DEFAULT_SHOWCASE,
  DIARY_PAGE_SIZE,
  NO_COVER,
  fetchAccountPreferences,
  fetchDiaryPage,
  fetchFavorites,
  fetchFollowPeople,
  fetchIsBlocked,
  fetchLists,
  fetchProfileShowcase,
  fetchPublicProfile,
  fetchSharedClubs,
  removeFollower,
  reportMember,
  saveBlock,
  saveFavoriteGenres,
  saveProfileShowcase,
  saveProfileTheme,
  type AccountPreferences,
  type DiaryEntry,
  type DiaryPage,
  type FavoriteEntry,
  type FollowDirection,
  type FollowPeople,
  type ListSummary,
  type ProfileCover,
  type ProfilePatch,
  type ProfileShowcase,
  type PublicProfile,
} from '@clube-do-jogo/data';
import {
  audienceCode,
  blockResultLabel,
  coverEditorLabels,
  diaryErrorMessage,
  followerRemovedLabel,
  profileLabels,
  type ProfileAudience,
  type Profile,
  type ProfileGenre,
  type ProfileWithGames,
  type ThemeId,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { account, reader, useClientSession, type ClientSession } from './session';

type Scope = Pick<ClientSession, 'sessionEpoch' | 'userId' | 'isDemo'>;
const seen = (audience: ProfileAudience | null) => (audience ? audienceCode(audience) : 'live');

export const profileKeys = {
  card: (s: Scope, id: string) => keys.publicProfile(s, id),
  logs: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'logs', id, seen(audience)] as const,
  lists: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'lists', id, seen(audience)] as const,
  favorites: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'favorites', id, seen(audience)] as const,
  showcase: (s: Scope, id: string) => [...keys.diary(s), 'showcase', id] as const,
  library: (s: Scope, id: string) => [...keys.diary(s), 'person-library', id] as const,
  people: (s: Scope, id: string, direction: FollowDirection) => [...keys.followPeople(s), direction, id] as const,
  graph: (s: Scope) => keys.follows(s),
  blocked: (s: Scope, id: string) => [...keys.diary(s), 'blocked', id] as const,
  sharedClubs: (s: Scope, id: string) => [...keys.diary(s), 'shared-clubs', id] as const,
};

const live = (session: ClientSession) => session.ready && !session.isDemo;

export function publicProfileQuery(session: ClientSession, profileId: string) {
  return queryOptions<PublicProfile | null, Error>({
    queryKey: profileKeys.card(session, profileId),
    enabled: live(session) && !!profileId,
    staleTime: 3_000,
    queryFn: () => fetchPublicProfile(reader(session), profileId),
  });
}

export function usePublicProfile(profileId: string) {
  return useQuery(publicProfileQuery(useClientSession(), profileId));
}

export function useProfileCard(profileId: string) {
  const session = useClientSession();
  return useQuery({
    queryKey: [...profileKeys.card(session, profileId), 'demo'],
    enabled: session.ready && session.isDemo && !!profileId,
    queryFn: () => session.dataClient.readProfile(profileId, true),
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
    const coverOf = ({ gameIds, games, tone, framing, intensity, cuts }: ProfileCover): ProfileCover => ({ gameIds, games, tone, framing, intensity, cuts });
    async function writeCover(next: ProfileCover, message: string): Promise<void> {
      const client = session.isDemo ? null : account(session);
      if (!me) return;
      const key = profileKeys.showcase(session, me);
      const previous = coverOf(queryClient.getQueryData<ProfileShowcase>(key) ?? DEFAULT_SHOWCASE);
      const show = (cover: ProfileCover) => queryClient.setQueryData<ProfileShowcase>(key, (current) => ({ ...(current ?? DEFAULT_SHOWCASE), ...coverOf(cover) }));
      if (client) await saveProfileShowcase(client, me, next);
      show(next);
      session.notify.show({
        message,
        undo: () =>
          void (client ? saveProfileShowcase(client, me, previous) : Promise.resolve()).then(
            () => show(previous),
            () => session.notify.show({ message: coverEditorLabels.undoFailed, tone: 'error' }),
          ),
      });
    }
    const saveCover = (next: ProfileCover) => writeCover(next, coverEditorLabels.saved);
    const restoreCover = () => writeCover(NO_COVER, coverEditorLabels.restored);
    return { saveGenres, setTheme, saveCover, restoreCover };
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
