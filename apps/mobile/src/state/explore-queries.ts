import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ExploreFriends, ExploreHome, StaffPost } from '@clube-do-jogo/domain';
import { useAppInternal } from './app-provider';
import { useFollow } from './diary-queries';

type Context = ReturnType<typeof useAppInternal>;

const STALE_TIME = 60_000;

function exploreKey({ sessionEpoch, userId }: Pick<Context, 'sessionEpoch' | 'userId'>, ...parts: string[]) {
  return ['explore', sessionEpoch, userId, ...parts] as const;
}

function live(context: Context) {
  return context.ready && Boolean(context.userId) && !context.isDemo;
}

export function useHome({ enabled }: { enabled: boolean }) {
  const context = useAppInternal();
  return useQuery<ExploreHome, Error>({
    queryKey: exploreKey(context, 'home'),
    enabled: enabled && live(context),
    staleTime: STALE_TIME,
    queryFn: () => context.dataClient.explore.readHome(),
  });
}

export function useFriends({ enabled }: { enabled: boolean }) {
  const context = useAppInternal();
  return useQuery<ExploreFriends, Error>({
    queryKey: exploreKey(context, 'friends'),
    enabled: enabled && live(context),
    staleTime: STALE_TIME,
    queryFn: () => context.dataClient.explore.readFriends(),
  });
}

export function useStaffPost(postId: string) {
  const context = useAppInternal();
  return useQuery<StaffPost | null, Error>({
    queryKey: exploreKey(context, 'staff-post', postId),
    enabled: live(context) && Boolean(postId),
    staleTime: STALE_TIME,
    queryFn: () => context.dataClient.explore.readStaffPost(postId),
  });
}

export function useFollowSuggestion() {
  const { queryClient, sessionEpoch, userId } = useAppInternal();
  const { mutateAsync } = useFollow();
  return useCallback(async (personId: string, follow: boolean) => {
    const scope = { sessionEpoch, userId };
    const mark = (following: boolean) => queryClient.setQueryData<ExploreHome>(exploreKey(scope, 'home'), home => home && {
      ...home,
      people: home.people.map(person => (person.id === personId ? { ...person, i_follow: following } : person)),
    });
    mark(follow);
    try {
      await mutateAsync({ userId: personId, follow });
      await queryClient.invalidateQueries({ queryKey: exploreKey(scope, 'friends') });
    } catch {
      mark(!follow);
    }
  }, [mutateAsync, queryClient, sessionEpoch, userId]);
}
