import { useMutation, useQuery } from '@tanstack/react-query';
import { answerFollowRequest, fetchFollowRequests, removeFollower, saveFollow, type FollowRequest } from '@clube-do-jogo/data';
import { followState, isFollowActive, toggledFollowState, type FollowState } from '@clube-do-jogo/domain';
import { getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from './app-provider';
import { useProfileShowcase, useProfileStats } from './diary-queries';
import { exploreKey, markHomeFollow } from './explore-cache';

type Context = ReturnType<typeof useAppInternal>;

function account() {
  const client = getMobileSupabaseClient();
  if (!client) throw new Error('Entre na sua conta para continuar.');
  return client;
}

function requestsKey(context: Context) {
  return ['diary', context.sessionEpoch, context.userId, 'follow-requests'] as const;
}

export function useFollow() {
  const context = useAppInternal();
  return useMutation<FollowState, Error, { userId: string; follow: boolean }>({
    mutationFn: async ({ userId, follow }) => (await saveFollow(account(), userId, follow)) ?? 'open',
    onSuccess: (state, { userId }) => markHomeFollow(context.queryClient, context, userId, state),
    onSettled: () => {
      void context.queryClient.invalidateQueries({ queryKey: ['diary'] });
      void context.queryClient.invalidateQueries({ queryKey: exploreKey(context, 'friends') });
    },
  });
}

export function useProfileFollow(profileId: string) {
  const stats = useProfileStats(profileId);
  const showcase = useProfileShowcase(profileId);
  const follow = useFollow();
  if (!stats.data?.visible) return { state: null, loading: stats.isLoading, toggle: () => undefined };
  const locked = showcase.data?.locked === true;
  const saved = followState({ following: stats.data.is_following, requested: showcase.data?.requested, locked });
  return {
    state: follow.isPending ? toggledFollowState(saved, locked) : saved,
    loading: false,
    toggle: (onError: (error: Error) => void) => {
      if (!follow.isPending) follow.mutate({ userId: profileId, follow: !isFollowActive(saved) }, { onError });
    },
  };
}

export function useFollowRequests() {
  const context = useAppInternal();
  return useQuery<FollowRequest[], Error>({
    queryKey: requestsKey(context),
    enabled: context.ready && Boolean(context.userId) && !context.isDemo,
    staleTime: 0,
    queryFn: () => fetchFollowRequests(account()),
  });
}

export function useAnswerFollowRequest() {
  const context = useAppInternal();
  return useMutation<void, Error, { requesterId: string; accept: boolean }>({
    mutationFn: ({ requesterId, accept }) => answerFollowRequest(account(), requesterId, accept),
    onMutate: ({ requesterId }) => {
      context.queryClient.setQueryData<FollowRequest[]>(requestsKey(context), requests => requests?.filter(person => person.id !== requesterId));
    },
    onSettled: () => {
      void context.queryClient.invalidateQueries({ queryKey: ['diary'] });
      void context.queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useRemoveFollower() {
  const context = useAppInternal();
  return useMutation<void, Error, string>({
    mutationFn: userId => removeFollower(account(), userId),
    onSettled: () => void context.queryClient.invalidateQueries({ queryKey: ['diary'] }),
  });
}
