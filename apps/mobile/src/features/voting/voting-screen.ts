import {
  unvotedItems,
  type ParticipationGame,
  type ParticipationMember,
  type RankingGroup,
  type VoteParticipation,
  type VotingProgress,
} from '@clube-do-jogo/domain';

export function unvotedGroups(groups: readonly RankingGroup[]): RankingGroup[] {
  return groups
    .map(group => ({ ...group, items: unvotedItems(group.items) }))
    .filter(group => group.items.length > 0);
}

export interface BallotProgress extends VotingProgress {
  ballot: string;
}

export function justFinishedVoting(previous: BallotProgress | null, current: BallotProgress): boolean {
  return previous !== null
    && previous.ballot === current.ballot
    && previous.pending > 0
    && current.total > 0
    && current.pending === 0
    && current.voted > previous.voted;
}

export interface PendingMember {
  member: ParticipationMember;
  games: ParticipationGame[];
}

export function participationSections(participation: VoteParticipation): { pending: PendingMember[]; done: ParticipationMember[] } {
  const games = new Map(participation.games.map(game => [game.id, game]));
  const members = participation.members.map(member => ({
    member,
    games: member.missingGameIds.flatMap(id => games.get(id) ?? []),
  }));
  return {
    pending: members.filter(entry => entry.games.length > 0),
    done: members.filter(entry => entry.games.length === 0).map(entry => entry.member),
  };
}
