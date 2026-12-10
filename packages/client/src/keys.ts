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
  catalog: (s: Scope) => ['catalog', ...scopeOf(s)] as const,
  gameClubs: (s: Scope, gameId: string) => ['diary', ...scopeOf(s), 'game-clubs', gameId] as const,
  userPlatforms: (s: Scope) => ['user-platforms', ...scopeOf(s)] as const,
  mugshots: (s: Scope, gameId: string) => ['mugshots', ...scopeOf(s), gameId] as const,
  rewards: (s: Scope) => ['rewards', ...scopeOf(s)] as const,
  notificationBadges: (s: Scope) => ['notifications', ...scopeOf(s), 'badges'] as const,
};
