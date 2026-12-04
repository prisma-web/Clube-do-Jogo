import type { QueryClient } from '@tanstack/react-query';
import { withFollowState, type ExploreHome, type FollowState } from '@clube-do-jogo/domain';

type Scope = { sessionEpoch: number; userId: string | null };

export function exploreKey({ sessionEpoch, userId }: Scope, ...parts: string[]) {
  return ['explore', sessionEpoch, userId, ...parts] as const;
}

export function markHomeFollow(queryClient: QueryClient, scope: Scope, personId: string, state: FollowState) {
  queryClient.setQueryData<ExploreHome>(exploreKey(scope, 'home'), home => home && {
    ...home,
    people: home.people.map(person => (person.id === personId ? withFollowState(person, state) : person)),
  });
}
