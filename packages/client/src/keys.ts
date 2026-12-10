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
  notificationBadges: (s: Scope) => ['notifications', ...scopeOf(s), 'badges'] as const,
  clubCards: (s: Scope, clubIds: readonly string[]) => ['club-cards', ...scopeOf(s), clubIds.join(',')] as const,
  clubAppearance: (s: Scope, clubIds: readonly string[]) => ['club-appearance', ...scopeOf(s), clubIds.join(',')] as const,
  clubSettings: (s: Scope, clubId: string) => ['club-settings', ...scopeOf(s), clubId] as const,
  inviteSetting: (s: Scope, clubId: string) => ['club-invite-setting', ...scopeOf(s), clubId] as const,
  invites: (s: Scope, clubId: string) => ['club-invites', ...scopeOf(s), clubId] as const,
  invitePreview: (s: Scope, value: string) => ['invite-preview', ...scopeOf(s), value] as const,
  meetings: (s: Scope, clubId: string) => ['meetings', ...scopeOf(s), clubId] as const,
  meeting: (s: Scope, meetingId: string) => ['meeting', ...scopeOf(s), meetingId] as const,
  clubPlan: (s: Scope, clubId: string) => ['club-plan', ...scopeOf(s), clubId] as const,
  purchases: (s: Scope, clubId: string) => ['purchases', ...scopeOf(s), clubId] as const,
  billingProducts: (s: Scope) => ['billing-products', ...scopeOf(s)] as const,
  clubModeration: (s: Scope, clubId: string, manager: boolean) => ['club-moderation', ...scopeOf(s), clubId, manager] as const,
};
