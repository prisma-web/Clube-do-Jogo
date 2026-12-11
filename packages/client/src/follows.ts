import { useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { fetchFollowGraph, saveFollow, type FollowGraph, type PublicProfile } from '@clube-do-jogo/data';
import { diaryErrorMessage, followResultLabel, followState, type FollowState, type ProfileStats } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { patchQuery } from './query-cache';
import { account, useClientSession } from './session';

const EMPTY_GRAPH: FollowGraph = { following: [], followers: [], requested: [] };

export function useFollowGraph() {
  const session = useClientSession();
  return useQuery<FollowGraph, Error>({
    queryKey: keys.follows(session),
    enabled: session.ready && (!!session.userId || session.isDemo),
    queryFn: () => (session.isDemo ? Promise.resolve(EMPTY_GRAPH) : fetchFollowGraph(account(session), session.userId!)),
    staleTime: 60_000,
  });
}

export function useFollowState(userId: string, locked?: boolean): FollowState | null {
  const graph = useFollowGraph();
  if (!graph.data) return null;
  return followState({ following: graph.data.following.includes(userId), requested: graph.data.requested.includes(userId), locked });
}

function patchStats(queryClient: QueryClient, prefix: QueryKey, update: (stats: Extract<ProfileStats, { visible: true }>) => ProfileStats) {
  queryClient.setQueriesData<ProfileStats>({ queryKey: prefix }, (stats) => (stats?.visible ? update(stats) : stats));
}

export interface FollowTarget {
  id: string;
  name?: string | null;
  locked?: boolean;
}

export function useFollowActions() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => {
    const me = session.userId ?? '';
    const graphKey = keys.follows(session);
    async function setFollow(person: FollowTarget, follow: boolean, { quiet }: { quiet?: boolean } = {}): Promise<boolean> {
      if (!me || person.id === me) return false;
      const { id, locked } = person;
      const apply = (next: FollowState): FollowState => {
        const graph = queryClient.getQueryData<FollowGraph>(graphKey);
        const before = graph ? followState({ following: graph.following.includes(id), requested: graph.requested.includes(id), locked }) : next;
        const place = (ids: string[], placed: boolean) => [...ids.filter((other) => other !== id), ...(placed ? [id] : [])];
        const following = next === 'following';
        patchQuery<FollowGraph>(queryClient, graphKey, (current) => ({ ...current, following: place(current.following, following), requested: place(current.requested, next === 'requested') }));
        const step = following ? 1 : -1;
        patchStats(queryClient, keys.stats(session, id), (stats) =>
          stats.is_following !== following ? { ...stats, is_following: following, followers: Math.max(0, stats.followers + step) } : stats,
        );
        if ((before === 'following') !== following)
          patchStats(queryClient, keys.stats(session, me), (stats) => ({ ...stats, following: Math.max(0, stats.following + step) }));
        patchQuery<PublicProfile | null>(queryClient, keys.publicProfile(session, id), (card) => (card?.profile_locked && !following ? { ...card, can_view: false } : card));
        return before;
      };
      const closed = followState({ following: false, locked });
      const expected: FollowState = !follow ? closed : locked ? 'requested' : 'following';
      const before = apply(expected);
      let after: FollowState = expected;
      try {
        if (!session.isDemo) after = (await saveFollow(account(session), id, follow)) ?? closed;
      } catch (error) {
        apply(before);
        void queryClient.invalidateQueries({ queryKey: graphKey });
        void queryClient.invalidateQueries({ queryKey: keys.stats(session, id) });
        void queryClient.invalidateQueries({ queryKey: keys.stats(session, me) });
        session.notify.show({ message: diaryErrorMessage(error), tone: 'error' });
        return false;
      }
      if (after !== expected) apply(after);
      if (!quiet || after === 'requested')
        session.notify.show({
          message: followResultLabel(before, after, person.name || 'esta pessoa'),
          undo: () => void setFollow(person, !follow, { quiet: true }),
        });
      if (!session.isDemo)
        for (const queryKey of [graphKey, keys.stats(session, id), keys.stats(session, me), keys.followPeople(session), keys.publicProfile(session, id), keys.exploreFriends(session)]) void queryClient.invalidateQueries({ queryKey });
      return true;
    }
    return { setFollow };
  }, [queryClient, session]);
}
