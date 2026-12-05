import { normalizeAvatarCrop } from './avatar';
import type { RankingGroup } from './ranking-view';
import type { AvatarCrop, RankingItem } from './types';

export interface VotingProgress {
  total: number;
  voted: number;
  pending: number;
}

export function votingProgress(items: readonly Pick<RankingItem, 'votedByMe'>[]): VotingProgress {
  const voted = items.filter(item => item.votedByMe).length;
  return { total: items.length, voted, pending: items.length - voted };
}

export function allVoted(progress: VotingProgress): boolean {
  return progress.total > 0 && progress.pending === 0;
}

export function unvotedItems<T extends Pick<RankingItem, 'votedByMe'>>(items: readonly T[]): T[] {
  return items.filter(item => !item.votedByMe);
}

export function pendingVotingItems<T extends Pick<RankingItem, 'votedByMe' | 'addedAt' | 'game'>>(
  items: readonly T[],
  answeredGameIds: Iterable<string> = [],
  limit = 8,
): T[] {
  const answered = new Set(answeredGameIds);
  return unvotedItems(items)
    .filter(item => !answered.has(item.game.id))
    .sort((left, right) => right.addedAt.localeCompare(left.addedAt))
    .slice(0, limit);
}

export interface ParticipationGame {
  id: string;
  title: string;
  image_url: string | null;
}

export interface ParticipationMember {
  id: string;
  name: string;
  avatar_url: string | null;
  avatar_crop: AvatarCrop | null;
  role: string;
  missingGameIds: string[];
}

export interface VoteParticipation {
  voteMonth: string | null;
  games: ParticipationGame[];
  members: ParticipationMember[];
}

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export function parseVoteParticipation(value: unknown): VoteParticipation {
  const raw = record(value);
  return {
    voteMonth: text(raw.vote_month),
    games: list(raw.games).map(record).flatMap(game => {
      const id = text(game.id);
      return id ? [{ id, title: text(game.title) ?? '', image_url: text(game.image_url) }] : [];
    }),
    members: list(raw.members).map(record).flatMap(member => {
      const id = text(member.id);
      if (!id) return [];
      return [{
        id,
        name: text(member.name) ?? 'Membro',
        avatar_url: text(member.avatar_url),
        avatar_crop: member.avatar_crop && typeof member.avatar_crop === 'object' ? normalizeAvatarCrop(record(member.avatar_crop)) : null,
        role: text(member.role) ?? 'member',
        missingGameIds: list(member.missing_game_ids).flatMap(game => (typeof game === 'string' ? [game] : [])),
      }];
    }),
  };
}

export function everyoneVoted(participation: VoteParticipation): boolean {
  return participation.games.length > 0 && participation.members.every(member => member.missingGameIds.length === 0);
}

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

export function everyMemberCollapsed(pending: readonly PendingMember[], collapsed: ReadonlySet<string>): boolean {
  return pending.length > 0 && pending.every(entry => collapsed.has(entry.member.id));
}

export function toggleMemberCollapsed(collapsed: ReadonlySet<string>, memberId: string): ReadonlySet<string> {
  const next = new Set(collapsed);
  if (next.has(memberId)) next.delete(memberId);
  else next.add(memberId);
  return next;
}

export function toggleAllMembersCollapsed(pending: readonly PendingMember[], collapsed: ReadonlySet<string>): ReadonlySet<string> {
  return everyMemberCollapsed(pending, collapsed) ? new Set() : new Set(pending.map(entry => entry.member.id));
}

export function collapsedMembersParam(collapsed: ReadonlySet<string>): string | null {
  return collapsed.size ? [...collapsed].sort().join(',') : null;
}

export function collapsedMembersFromParam(param: string | null | undefined): ReadonlySet<string> {
  return new Set((param ?? '').split(',').map(id => id.trim()).filter(Boolean));
}
