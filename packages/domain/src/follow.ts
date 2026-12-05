export type FollowState = 'open' | 'locked' | 'requested' | 'following';

export function followState({ following, requested, locked }: { following: boolean; requested?: boolean; locked?: boolean }): FollowState {
  if (following) return 'following';
  if (requested) return 'requested';
  return locked ? 'locked' : 'open';
}

export function isFollowActive(state: FollowState): boolean {
  return state === 'following' || state === 'requested';
}

export function toggledFollowState(state: FollowState, locked: boolean): FollowState {
  return followState(isFollowActive(state) ? { following: false, locked } : { following: !locked, requested: locked, locked });
}

export interface FollowPersonState {
  i_follow: boolean;
  profile_locked?: boolean;
  follow_requested?: boolean;
}

export function personFollowState({ i_follow, profile_locked, follow_requested }: FollowPersonState): FollowState {
  return followState({ following: i_follow, requested: follow_requested, locked: profile_locked });
}

export function withFollowState<T extends FollowPersonState>(person: T, state: FollowState): T {
  return { ...person, i_follow: state === 'following', follow_requested: state === 'requested' };
}
