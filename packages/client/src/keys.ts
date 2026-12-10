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
  exploreHome: (s: Scope) => ['explore', ...scopeOf(s), 'home'] as const,
  exploreFriends: (s: Scope) => ['explore', ...scopeOf(s), 'friends'] as const,
  staffPost: (s: Scope, id: string) => ['explore', ...scopeOf(s), 'staff-post', id] as const,
  pendingVotes: (s: Scope) => ['pending-votes', ...scopeOf(s)] as const,
  gotyEdition: (s: Scope) => ['goty', ...scopeOf(s), 'edition'] as const,
  gotyCard: (s: Scope, year: number) => ['goty', ...scopeOf(s), 'card', year] as const,
  goty: (s: Scope, year: number) => ['goty', ...scopeOf(s), 'state', year] as const,
  gotyPerson: (s: Scope, year: number, personId: string) => ['goty', ...scopeOf(s), 'person', year, personId] as const,
  gotySearch: (s: Scope, query: string, allYears: boolean) => ['goty', ...scopeOf(s), 'search', query, allYears] as const,
  clubCards: (s: Scope) => ['clubs', ...scopeOf(s), 'cards'] as const,
  meetings: (s: Scope, clubId: string) => ['meetings', ...scopeOf(s), clubId] as const,
  retrospectiveYear: (s: Scope, clubId: string, year: number) => ['retrospective', ...scopeOf(s), clubId, year] as const,
  notifications: (s: Scope) => ['notifications', ...scopeOf(s)] as const,
  notificationList: (s: Scope) => ['notifications', ...scopeOf(s), 'list'] as const,
  notificationSummary: (s: Scope) => ['notifications', ...scopeOf(s), 'summary'] as const,
};
