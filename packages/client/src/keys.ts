import type { ClientSession } from './session';
import { scopeOf } from './session';

type Scope = Pick<ClientSession, 'sessionEpoch' | 'userId' | 'isDemo'>;

export const keys = {
  diary: (s: Scope) => ['diary', ...scopeOf(s)] as const,
  game: (s: Scope, gameId: string) => ['game', ...scopeOf(s), gameId] as const,
  discovery: (s: Scope, source: string) => ['discovery', ...scopeOf(s), source] as const,
  search: (s: Scope, query: string) => ['search', ...scopeOf(s), query] as const,
  registros: (s: Scope, gameId: string) => ['diary', ...scopeOf(s), 'registros', gameId] as const,
  followedRegistros: (s: Scope, gameId: string) => ['diary', ...scopeOf(s), 'followed-registros', gameId] as const,
  visibility: (s: Scope) => ['diary', ...scopeOf(s), 'visibility'] as const,
  favorite: (s: Scope, gameId: string) => ['diary', ...scopeOf(s), 'favorite', gameId] as const,
  rewards: (s: Scope) => ['rewards', ...scopeOf(s)] as const,
  shelves: (s: Scope) => ['diary', ...scopeOf(s), 'shelves'] as const,
  favorites: (s: Scope) => ['diary', ...scopeOf(s), 'favorites'] as const,
  logs: (s: Scope, userId: string) => ['diary', ...scopeOf(s), 'logs', userId] as const,
  stats: (s: Scope, userId: string) => ['diary', ...scopeOf(s), 'stats', userId] as const,
  lists: (s: Scope, ownerId: string) => ['diary', ...scopeOf(s), 'lists', ownerId] as const,
  list: (s: Scope, listId: string) => ['diary', ...scopeOf(s), 'list', listId] as const,
  follows: (s: Scope) => ['diary', ...scopeOf(s), 'follows'] as const,
  clubCycles: (s: Scope, clubId: string) => ['club', ...scopeOf(s), clubId, 'cycles'] as const,
  clubBadges: (s: Scope, clubId: string) => ['club', ...scopeOf(s), clubId, 'badges'] as const,
  platforms: (s: Scope) => ['diary', ...scopeOf(s), 'platforms'] as const,
};
