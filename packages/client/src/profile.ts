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
import { demoDiary } from './demo-diary';
import { useFavoriteGames } from './library';
import { useLists } from './lists';
import { rereadThreads } from './threads';
import { keys } from './keys';
import { patchQuery, writeQuery } from './query-cache';
import { account, reader, scopeOf, useClientSession, type ClientSession } from './session';
import { readVisitorProfile, signedOut } from './visitor-profile';

type Scope = Pick<ClientSession, 'sessionEpoch' | 'userId' | 'isDemo'>;
const seen = (audience: ProfileAudience | null) => (audience ? audienceCode(audience) : 'live');

export const profileKeys = {
  card: (s: Scope, id: string) => keys.publicProfile(s, id),
  logs: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'logs', id, seen(audience)] as const,
  lists: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'lists', id, seen(audience)] as const,
  favorites: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'favorites', id, seen(audience)] as const,
  showcase: (s: Scope, id: string) => [...keys.diary(s), 'showcase', id] as const,
  library: (s: Scope, id: string) => [...keys.diary(s), 'person-library', id] as const,
  games: (s: Scope, id: string, audience: ProfileAudience | null) => [...keys.diary(s), 'person-library', id, audience ? audienceCode(audience) : s.userId ? 'in' : 'out'] as const,
  people: (s: Scope, id: string, direction: FollowDirection) => [...keys.followPeople(s), direction, id] as const,
  graph: (s: Scope) => keys.follows(s),
  blocked: (s: Scope, id: string) => [...keys.diary(s), 'blocked', id] as const,
  sharedClubs: (s: Scope, id: string) => [...keys.diary(s), 'shared-clubs', id] as const,
};

const NO_ENTRIES: DiaryPage = { entries: [], hasMore: false };
const live = (session: ClientSession) => session.ready && !session.isDemo;

export const profileFailure = (session: ClientSession, error: Error | null): string =>
  signedOut(session) && error ? error.message : profileLabels.loadFailedMessage;

export function publicProfileQuery(session: ClientSession, profileId: string) {
  return queryOptions<PublicProfile | null, Error>({
    queryKey: profileKeys.card(session, profileId),
    enabled: live(session) && !!profileId,
    staleTime: 3_000,
    queryFn: async ({ client }) =>
      signedOut(session) ? ((await readVisitorProfile(client, session, profileId))?.card ?? null) : fetchPublicProfile(reader(session), profileId),
  });
}

export function usePublicProfile(profileId: string, enabled = true) {
  const options = publicProfileQuery(useClientSession(), profileId);
  return useQuery({ ...options, enabled: enabled && options.enabled });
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
    queryFn: async ({ client, pageParam }) => {
      if (session.isDemo) return profileId === session.userId && !audience ? demoDiary() : NO_ENTRIES;
      if (signedOut(session))
        return (pageParam ? await session.dataClient.explore.readPublicDiary(profileId!, pageParam as number) : (await readVisitorProfile(client, session, profileId!))?.diary) ?? NO_ENTRIES;
      return fetchDiaryPage(reader(session), profileId!, pageParam ? { offset: pageParam as number } : { limit: DIARY_PAGE_SIZE }, audience);
    },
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
    isLoading: query.isLoading,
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
    queryFn: async ({ client }) => {
      if (session.isDemo) return [];
      return signedOut(session) ? ((await readVisitorProfile(client, session, profileId!))?.lists ?? []) : fetchLists(reader(session), profileId!, audience);
    },
  });
}

export function useProfileFavorites(profileId: string | null, audience: ProfileAudience | null) {
  const session = useClientSession();
  return useQuery<FavoriteEntry[], Error>({
    queryKey: profileKeys.favorites(session, profileId ?? '', audience),
    enabled: session.ready && !!profileId,
    queryFn: async ({ client }) => {
      if (session.isDemo) return [];
      return signedOut(session) ? ((await readVisitorProfile(client, session, profileId!))?.favorites ?? []) : fetchFavorites(reader(session), profileId!, audience);
    },
  });
}

const ownView = (session: ClientSession, profileId: string | null, audience: ProfileAudience | null) => !!profileId && profileId === session.userId && !audience;

export function useFavoritesOf(profileId: string | null, audience: ProfileAudience | null = null) {
  const session = useClientSession();
  const own = ownView(session, profileId, audience);
  const mine = useFavoriteGames(own);
  const theirs = useProfileFavorites(own ? null : profileId, audience);
  return own ? mine : theirs;
}

export function useListsOf(ownerId: string | null, audience: ProfileAudience | null = null) {
  const session = useClientSession();
  const own = ownView(session, ownerId, audience);
  const mine = useLists(own ? ownerId : null);
  const theirs = useProfileLists(own ? null : ownerId, audience);
  return own ? mine : theirs;
}

export function useProfileShowcase(profileId: string) {
  const session = useClientSession();
  return useQuery<ProfileShowcase, Error>({
    queryKey: profileKeys.showcase(session, profileId),
    enabled: session.ready && !!profileId,
    queryFn: async ({ client }) => {
      if (session.isDemo) return DEFAULT_SHOWCASE;
      return signedOut(session) ? ((await readVisitorProfile(client, session, profileId))?.showcase ?? DEFAULT_SHOWCASE) : fetchProfileShowcase(reader(session), profileId);
    },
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

const EMPTY_LIBRARY: Omit<ProfileWithGames, 'profile'> = { backlog: [], completed: [], favorites: [], library: [], platforms: [], votedGameIds: [], rankingGameIds: [] };

export function useProfileWithGames(profileId: string, audience: ProfileAudience | null) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useQuery<ProfileWithGames, Error>({
    queryKey: profileKeys.games(session, profileId, audience),
    enabled: session.ready && !!profileId,
    staleTime: 120_000,
    queryFn: async () => {
      if (session.isDemo) return session.dataClient.readLibrary({ profileId, userId: session.userId ?? '', isDemo: true });
      const [card, library] = await Promise.all([
        queryClient.fetchQuery(publicProfileQuery(session, profileId)),
        session.userId && !audience ? session.dataClient.readLibrary({ profileId, userId: session.userId, isDemo: false }) : Promise.resolve(null),
      ]);
      const profile: Profile | null = card && { id: card.id, name: card.name, avatar_url: card.avatar_url, avatar_crop: card.avatar_crop, bio: card.bio, created_at: card.created_at };
      return { ...(library ?? EMPTY_LIBRARY), profile };
    },
  });
}

export function useFollowPeople(profileId: string, direction: FollowDirection) {
  const session = useClientSession();
  return useQuery<FollowPeople | null, Error>({
    queryKey: profileKeys.people(session, profileId, direction),
    enabled: session.ready && !!profileId,
    queryFn: async () => {
      if (session.isDemo) return { people: [], total: 0, hidden: 0 };
      return signedOut(session) ? session.dataClient.explore.readPublicPeople(profileId, direction) : fetchFollowPeople(reader(session), profileId, direction);
    },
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
        writeQuery(queryClient, profileKeys.blocked(session, profileId), next);
        for (const queryKey of [keys.blocked(session), profileKeys.graph(session), ['discovery'], ['explore', ...scopeOf(session)]]) void queryClient.invalidateQueries({ queryKey });
        rereadThreads(queryClient);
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
      writeQuery<ProfileShowcase>(queryClient, profileKeys.showcase(session, me), (current) => ({ ...(current ?? DEFAULT_SHOWCASE), genres }));
      session.notify.show({ message: profileLabels.genresSaved });
      return true;
    }
    async function setTheme(theme: ThemeId | null, current: string | null): Promise<void> {
      if (!me || session.isDemo || theme === current) return;
      const key = profileKeys.card(session, me);
      const show = (value: string | null) => patchQuery<PublicProfile | null>(queryClient, key, (card) => (card ? { ...card, profile_theme: value } : card));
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
      const show = (cover: ProfileCover) => writeQuery<ProfileShowcase>(queryClient, key, (current) => ({ ...(current ?? DEFAULT_SHOWCASE), ...coverOf(cover) }));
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
      patchQuery<PublicProfile | null>(queryClient, profileKeys.card(session, saved.id), (card) => (card ? { ...card, ...patch } : card));
      void queryClient.invalidateQueries({ queryKey: profileKeys.card(session, saved.id) });
      return saved;
    },
    [queryClient, session],
  );
}
