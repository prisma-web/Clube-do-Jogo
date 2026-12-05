import { normalizeAvatarCrop } from './avatar';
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
