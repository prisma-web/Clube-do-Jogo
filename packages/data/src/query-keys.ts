import { audienceCode, type ProfileAudience, type ThreadKind } from '@clube-do-jogo/domain';
import type { FollowDirection } from './diary';

type KeyPart = string | number | boolean | null | undefined;

const diary = {
  logs: (userId: string) => `diary:logs:${userId}`,
  shelves: (userId: string) => `diary:shelves:${userId}`,
  favorites: (userId: string) => `diary:favorites:${userId}`,
  lists: (userId: string) => `diary:lists:${userId}`,
  list: (listId: string) => `diary:list:${listId}`,
  stats: (userId: string) => `diary:stats:${userId}`,
  people: (userId: string, direction: FollowDirection) => `diary:people:${direction}:${userId}`,
  preview: (audience: ProfileAudience, rawKey: string) => `preview:${audienceCode(audience)}:${rawKey}`,
  registros: (gameId: string) => `diary:registros:${gameId}`,
  followedRegistros: (gameId: string) => `diary:followed-registros:${gameId}`,
  notedGames: (userId: string) => `diary:noted-games:${userId}`,
  noteTimes: (gameId: string) => `diary:note-times:${gameId}`,
  gameClubs: (gameId: string) => `diary:game-clubs:${gameId}`,
  gameLists: (gameId: string) => `diary:game-lists:${gameId}`,
  publicProfile: (profileId: string) => `profile:public:${profileId}`,
  favorite: (gameId: string) => `diary:favorite:${gameId}`,
  follows: 'diary:follows',
  followRequests: 'diary:follow-requests',
  visibility: 'diary:visibility',
  platforms: 'diary:platforms',
} as const;

export const queryKeys = {
  diary,
  thread: (kind: ThreadKind, threadId: string) => `thread:${kind}:${threadId}`,
  clubMembers: 'club-members',
  clubMembersByRole: (manager: boolean) => `club-members:${manager}`,
  invites: 'club-invites',
  inviteSetting: 'club-invite-setting',
  invitePreview: (value: string | undefined, viewerId: string | null) => `invite-preview:${value}:${viewerId ?? 'anon'}`,
  notifications: 'notifications',
  meetings: 'meetings',
  meeting: (meetingId: string) => `meeting:${meetingId}`,
  homeMeetings: (clubId: string | undefined) => `home-meetings:${clubId}`,
  clubCards: (clubIds: readonly string[]) => `club-cards:${clubIds.join(',')}`,
  clubModeration: (admin: boolean) => `club-moderation:${admin}`,
  clubPlan: 'club-plan',
  purchases: (clubId: string) => `purchases:${clubId}`,
  clubBadges: (isDemo: boolean, userId: string | null | undefined, clubRevision: number) =>
    `club-badges:${isDemo}:${userId ?? ''}:${clubRevision}`,
  monthClosing: (isDemo: boolean, userId: string | null | undefined, month: string | null, clubRevision: number) =>
    `month-closing:${isDemo}:${userId ?? ''}:${month}:${clubRevision}`,
  classProgress: (gameId: string | null | undefined, snapshotMonth: string | null | undefined) =>
    `class-progress:${gameId}:${snapshotMonth || 'live'}`,
  game: (gameId: string) => `game:${gameId}`,
  gameMugshots: (gameId: string) => `game-mugshots:${gameId}`,
  userPlatforms: (userId: string | null | undefined) => `user-platforms:${userId}`,
  discoverHasRated: 'discover:has-rated',
  profileGames: (profileId: string, audience: ProfileAudience | null | undefined, signedIn: boolean) =>
    audience
      ? `profile-games:${profileId}:como:${audienceCode(audience)}`
      : `profile-games:${profileId}:${signedIn ? 'in' : 'out'}`,
  profileShowcase: (profileId: string) => `profile:showcase:${profileId}`,
  profileBlocked: (profileId: string) => `profile:blocked:${profileId}`,
  profileClubs: (profileId: string) => `profile:clubs:${profileId}`,
  accountPreferences: (userId: string | null | undefined) => `account:preferences:${userId}`,
  retrospective: (year: number, userId: string | null, isDemo: boolean) => `retrospective:${year}:${userId}:${isDemo}`,
  exploreHome: 'explore-home',
  exploreFriends: 'explore-friends',
  staffPost: (id: string) => `staff-post:${id}`,
  searchAll: (withPeople: boolean, search: string) => `search-all:${withPeople}:${search}`,
  searchLists: (search: string, genre: KeyPart, year: KeyPart, sort: string) =>
    `search-lists:${search}:${genre}:${year}:${sort}`,
  searchPeople: (search: string) => `search-people:${search}`,
  suggestedPeople: 'suggested-people',
  discover: (filterValues: readonly KeyPart[]) => `discover:${filterValues.join(':')}`,
  ranking: (month: string, isHistorical: boolean, userId: string | undefined) =>
    `ranking:${month}:${isHistorical}:${userId}`,
  gameOfMonth: (month: string) => `game-of-month:${month}`,
  votePrivacy: (userId: string | undefined) => `vote-privacy:${userId}`,
  voteParticipation: (voteMonth: string, userId: string | undefined) => `vote-participation:${voteMonth}:${userId}`,
  pendingVotes: (userId: string | undefined) => `pending-votes:${userId}`,
  cycleNoteSnapshots: (userId: string | undefined, month: string, gameId: string) =>
    `cycle-note-snapshots:${userId}:${month}:${gameId}`,
  notesCyclePeriods: (gameId: string, clubIds: readonly string[]) =>
    `notes-cycle-periods:${gameId}:${[...clubIds].sort().join(',')}`,
  goty: (editionYear: number) => `goty:${editionYear}`,
  gotyEdition: 'goty-edition',
  gotyPerson: (editionYear: number, personId: string | null) => `goty-person:${editionYear}:${personId}`,
  gotyCard: (editionYear: number | undefined) => `goty-card:${editionYear}`,
} as const;

export const queryPrefixes = {
  classProgress: 'class-progress:',
  clubBadges: 'club-badges:',
  exploreFriends: queryKeys.exploreFriends,
  explore: 'explore-',
} as const;

export const queryInvalidations = {
  afterRegistroSaved: (userId: string): string[] => [
    queryPrefixes.classProgress,
    queryPrefixes.clubBadges,
    queryPrefixes.exploreFriends,
    queryKeys.diary.stats(userId),
  ],
  afterStatsChanged: (): string[] => [queryPrefixes.clubBadges],
  afterFollowChanged: (): string[] => [queryPrefixes.exploreFriends],
  afterBlockChanged: (): string[] => [queryPrefixes.explore],
  afterPrivacyChanged: (userId: string): string[] => [queryKeys.diary.publicProfile(userId), queryKeys.diary.follows],
  afterFollowRequestAnswered: (): string[] => [queryKeys.diary.follows],
} as const;

export function matchesKeyPrefix(key: string, prefix: string): boolean {
  return key.split(':').slice(2).join(':').startsWith(prefix);
}
