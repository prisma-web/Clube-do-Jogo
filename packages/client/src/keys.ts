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
  preferences: (s: Scope) => ['account', ...scopeOf(s), 'preferences'] as const,
  sessions: (s: Scope) => ['account', ...scopeOf(s), 'sessions'] as const,
  blocked: (s: Scope) => ['account', ...scopeOf(s), 'blocked'] as const,
  followRequests: (s: Scope) => ['diary', ...scopeOf(s), 'follow-requests'] as const,
  platforms: (s: Scope) => ['diary', ...scopeOf(s), 'platforms'] as const,
  notificationBadges: (s: Scope) => ['notifications', ...scopeOf(s), 'badges'] as const,
};
