import type { ClientSession } from './session';
import { scopeOf } from './session';

type Scope = Pick<ClientSession, 'sessionEpoch' | 'userId' | 'isDemo'>;
type ClubScope = Scope & Pick<ClientSession, 'dataClient'>;

const clubOf = (s: ClubScope) => ['club', ...scopeOf(s), s.dataClient.clubId ?? 'none'] as const;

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
  club: (s: ClubScope) => clubOf(s),
  cycles: (s: ClubScope) => [...clubOf(s), 'cycles'] as const,
  ranking: (s: ClubScope, month: string, historical: boolean) => [...clubOf(s), 'ranking', month, historical] as const,
  voteLimit: (s: ClubScope) => [...clubOf(s), 'vote-limit'] as const,
  votePrivacy: (s: ClubScope) => [...clubOf(s), 'vote-privacy'] as const,
  voteParticipation: (s: ClubScope) => [...clubOf(s), 'vote-participation'] as const,
  classProgress: (s: ClubScope, gameId: string, month: string, historical: boolean) => [...clubOf(s), 'class-progress', gameId, month, historical] as const,
  monthClosing: (s: ClubScope, month: string) => [...clubOf(s), 'month-closing', month] as const,
  thread: (s: ClubScope, kind: string, threadId: string) => [...clubOf(s), 'thread', kind, threadId] as const,
  members: (s: ClubScope, manager: boolean) => [...clubOf(s), 'members', manager] as const,
  clubPicture: (s: Scope, clubId: string, version: string) => ['club-picture', ...scopeOf(s), clubId, version] as const,
  pendingVotes: (s: Scope) => ['pending-votes', ...scopeOf(s)] as const,
};
