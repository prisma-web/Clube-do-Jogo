import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createLatestSave,
  DEFAULT_ACCOUNT_PREFERENCES,
  fetchAccountPreferences,
  fetchBlockedPeople,
  listOwnSessions,
  saveAccountPreferences,
  saveBlock,
  saveRatingScale,
  type AccountPreferences,
  type AccountPreferencesChange,
  type BlockedPerson,
} from '@clube-do-jogo/data';
import { ACCOUNT_MESSAGES, consoleLabels, diaryErrorMessage, orderUserPlatforms, unblockedMessage, withoutUserPlatform, withUserPlatform, type RatingScale, type UserPlatform } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useFollowRequests } from './notifications';
import { writeQuery } from './query-cache';
import { account, useClientSession } from './session';

export function useAccountPreferences() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const key = keys.preferences(session);
  const query = useQuery<AccountPreferences, Error>({
    queryKey: key,
    enabled: session.ready && !!session.userId && !session.isDemo,
    queryFn: () => fetchAccountPreferences(account(session), session.userId!),
  });
  const saved = query.data;
  return {
    preferences: saved ?? DEFAULT_ACCOUNT_PREFERENCES,
    locked: !saved || session.isDemo,
    loading: !saved && !session.isDemo && !query.error,
    loadFailed: !!query.error && !saved,
    retry: () => void query.refetch(),
    async update(change: AccountPreferencesChange, message?: string): Promise<boolean> {
      if (!saved || !session.userId) return false;
      queryClient.setQueryData<AccountPreferences>(key, { ...saved, ...change });
      try {
        await saveAccountPreferences(account(session), session.userId, change);
      } catch {
        queryClient.setQueryData<AccountPreferences>(key, saved);
        session.notify.show({ message: ACCOUNT_MESSAGES.preferencesSaveFailed, tone: 'error' });
        return false;
      }
      if (message) session.notify.show({ message });
      return true;
    },
  };
}

export async function saveRatingScaleChoice(session: ReturnType<typeof useClientSession>, scale: RatingScale): Promise<void> {
  if (session.isDemo || !session.userId) return;
  await saveRatingScale(account(session), session.userId, scale);
}

export function useFollowRequestCount() {
  return useFollowRequests((requests) => requests.length);
}

export function useOwnSessions(revision = 0) {
  const session = useClientSession();
  return useQuery({
    queryKey: [...keys.sessions(session), revision],
    enabled: session.ready && !!session.userId && !session.isDemo,
    queryFn: () => listOwnSessions(account(session)),
  });
}

export function useBlockedPeople() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const key = keys.blocked(session);
  const query = useQuery<BlockedPerson[], Error>({
    queryKey: key,
    enabled: session.ready && !!session.userId && !session.isDemo,
    queryFn: () => fetchBlockedPeople(account(session), session.userId!),
  });
  const unblock = useMemo(
    () => async (person: BlockedPerson) => {
      const previous = queryClient.getQueryData<BlockedPerson[]>(key) ?? [];
      const without = () => queryClient.setQueryData<BlockedPerson[]>(key, (current) => (current ?? []).filter((item) => item.id !== person.id));
      without();
      try {
        await saveBlock(account(session), session.userId!, person.id, false);
      } catch {
        queryClient.setQueryData(key, previous);
        session.notify.show({ message: ACCOUNT_MESSAGES.unblockFailed, tone: 'error' });
        return;
      }
      session.notify.show({
        message: unblockedMessage(person.name),
        undo: () => {
          queryClient.setQueryData(key, previous);
          saveBlock(account(session), session.userId!, person.id, true).catch(without);
        },
      });
    },
    [key, queryClient, session],
  );
  return { query, unblock };
}

export function useMyPlatforms() {
  const session = useClientSession();
  return useQuery<UserPlatform[], Error>({
    queryKey: keys.platforms(session),
    enabled: session.ready && (!!session.userId || session.isDemo),
    staleTime: 300_000,
    queryFn: () => session.dataClient.readUserPlatforms(session.userId!, session.isDemo),
  });
}

export function useTogglePlatform() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => {
    const key = keys.platforms(session);
    return async (item: { id: number; name: string; abbreviation: string | null }, owned: boolean) => {
      const row: UserPlatform = { igdb_platform_id: item.id, name: item.name, abbreviation: item.abbreviation };
      const apply = (add: boolean) =>
        writeQuery<UserPlatform[]>(queryClient, key, (current) => (add ? withUserPlatform(current ?? [], row) : withoutUserPlatform(current ?? [], item.id)));
      apply(!owned);
      try {
        if (owned) await session.dataClient.removeUserPlatform({ userId: session.userId!, isDemo: session.isDemo, igdbPlatformId: item.id });
        else await session.dataClient.setUserPlatform({ userId: session.userId!, isDemo: session.isDemo, platform: { ...row, logo_url: null } });
      } catch (error) {
        apply(owned);
        session.notify.show({ message: diaryErrorMessage(error, ACCOUNT_MESSAGES.consoleSaveFailed), tone: 'error' });
      }
    };
  }, [queryClient, session]);
}

const platformOrderSaves = createLatestSave();

export function useReorderPlatforms() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => {
    const key = keys.platforms(session);
    return async (order: readonly number[]) => {
      writeQuery<UserPlatform[]>(queryClient, key, (current) => orderUserPlatforms(current ?? [], order));
      const outcome = await platformOrderSaves(key.join('|'), () =>
        session.dataClient.reorderUserPlatforms({ userId: session.userId!, isDemo: session.isDemo, order }),
      );
      if (outcome.status !== 'failed') return;
      void queryClient.invalidateQueries({ queryKey: key });
      session.notify.show({ message: diaryErrorMessage(outcome.error, consoleLabels.reorderFailed), tone: 'error' });
    };
  }, [queryClient, session]);
}
