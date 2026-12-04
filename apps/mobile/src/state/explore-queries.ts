import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isFollowActive, personFollowState, toggledFollowState, type CommunityPerson, type ExploreFriends, type ExploreHome, type StaffPost } from '@clube-do-jogo/domain';
import { useAppInternal } from './app-provider';
import { exploreKey, markHomeFollow } from './explore-cache';
import { useFollow } from './follow-queries';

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
  return useCallback(async (person: CommunityPerson) => {
    const scope = { sessionEpoch, userId };
    const state = personFollowState(person);
    markHomeFollow(queryClient, scope, person.id, toggledFollowState(state, person.profile_locked === true));
    try {
      await mutateAsync({ userId: person.id, follow: !isFollowActive(state) });
    } catch {
      markHomeFollow(queryClient, scope, person.id, state);
    }
  }, [mutateAsync, queryClient, sessionEpoch, userId]);
}
