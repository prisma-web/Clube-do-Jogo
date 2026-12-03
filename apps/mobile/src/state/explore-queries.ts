import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ExploreFriends, ExploreHome, StaffPost } from '@clube-do-jogo/domain';
import { useAppInternal } from './app-provider';
import { useFollow } from './diary-queries';
import { exploreKey, markHomeFollow } from './explore-cache';

type Context = ReturnType<typeof useAppInternal>;

const STALE_TIME = 60_000;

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
    markHomeFollow(queryClient, scope, personId, follow);
    try {
      await mutateAsync({ userId: personId, follow });
    } catch {
      markHomeFollow(queryClient, scope, personId, !follow);
    }
  }, [mutateAsync, queryClient, sessionEpoch, userId]);
}
