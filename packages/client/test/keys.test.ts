import assert from 'node:assert/strict';
import test from 'node:test';
import { createDataClient } from '@clube-do-jogo/data';
import { keys } from '../src/keys';
import type { ClientSession } from '../src/session';

type Name = keyof typeof keys;
type Build = (s: ClientSession, clubId: string) => readonly unknown[];

function session(clubId: string | null): ClientSession {
  return {
    ready: true,
    userId: 'user-1',
    isDemo: false,
    sessionEpoch: 1,
    dataClient: createDataClient({ clubId }),
    dataPort: () => null,
    newId: () => 'id',
    notify: { show: () => undefined, dismiss: () => undefined },
  };
}

const build: Record<Name, Build> = {
  diary: (s) => keys.diary(s),
  game: (s) => keys.game(s, 'g'),
  libraryOrder: (s) => keys.libraryOrder(s),
  link: (s) => keys.link(s, 'game', 'hades'),
  discovery: (s) => keys.discovery(s, 'popular'),
  search: (s) => keys.search(s, 'hades'),
  catalogPending: (s) => keys.catalogPending(s, 'hades'),
  registros: (s) => keys.registros(s, 'g'),
  followedRegistros: (s) => keys.followedRegistros(s, 'g'),
  visibility: (s) => keys.visibility(s),
  favorite: (s) => keys.favorite(s, 'g'),
  catalog: (s) => keys.catalog(s),
  noteImageUrls: (s) => keys.noteImageUrls(s, ['notes/u/k.webp']),
  noteTimes: (s) => keys.noteTimes(s, 'g'),
  cyclePeriods: (s, clubId) => keys.cyclePeriods(s, 'g', [clubId]),
  noteSnapshots: (s) => keys.noteSnapshots(s, 'g', '2026-12'),
  gameClubs: (s) => keys.gameClubs(s, 'g'),
  gameReviews: (s) => keys.gameReviews(s, 'g'),
  gameLists: (s) => keys.gameLists(s, 'g'),
  gameDescriptions: (s) => keys.gameDescriptions(s, ['g']),
  similarGames: (s) => keys.similarGames(s, 'g', '12'),
  mugshots: (s) => keys.mugshots(s, 'g'),
  rewards: (s) => keys.rewards(s),
  club: (s) => keys.club(s),
  cycles: (s) => keys.cycles(s),
  cycleArt: (s) => keys.cycleArt(s, '2026-12'),
  rankings: (s) => keys.rankings(s),
  ranking: (s) => keys.ranking(s, '2026-12', false),
  customGameIds: (s) => keys.customGameIds(s),
  voteLimit: (s) => keys.voteLimit(s),
  votePrivacy: (s) => keys.votePrivacy(s),
  voteParticipation: (s) => keys.voteParticipation(s),
  classProgress: (s) => keys.classProgress(s, 'g', '2026-12', false),
  monthClosing: (s) => keys.monthClosing(s, '2026-12'),
  thread: (s) => keys.thread(s, 'cycle', 't'),
  members: (s) => keys.members(s, false),
  clubPicture: (s, clubId) => keys.clubPicture(s, clubId, 'v1'),
  notificationBadges: (s) => keys.notificationBadges(s),
  clubAppearance: (s, clubId) => keys.clubAppearance(s, [clubId]),
  clubSettings: (s, clubId) => keys.clubSettings(s, clubId),
  inviteSetting: (s, clubId) => keys.inviteSetting(s, clubId),
  invites: (s, clubId) => keys.invites(s, clubId),
  invitePreview: (s) => keys.invitePreview(s, 'token'),
  meeting: (s) => keys.meeting(s, 'm'),
  clubPlan: (s, clubId) => keys.clubPlan(s, clubId),
  purchases: (s, clubId) => keys.purchases(s, clubId),
  billingProducts: (s) => keys.billingProducts(s),
  clubModeration: (s, clubId) => keys.clubModeration(s, clubId, true),
  shelves: (s) => keys.shelves(s),
  favorites: (s) => keys.favorites(s),
  marks: (s) => keys.marks(s),
  logs: (s) => keys.logs(s, 'user-1'),
  stats: (s) => keys.stats(s, 'user-1'),
  lists: (s) => keys.lists(s, 'user-1'),
  list: (s) => keys.list(s, 'l'),
  listMemberships: (s) => keys.listMemberships(s, 'g'),
  follows: (s) => keys.follows(s),
  publicProfile: (s) => keys.publicProfile(s, 'user-2'),
  followPeople: (s) => keys.followPeople(s),
  clubData: (s, clubId) => keys.clubData(s, clubId),
  clubCycles: (s, clubId) => keys.clubCycles(s, clubId),
  clubBadges: (s, clubId) => keys.clubBadges(s, clubId),
  preferences: (s) => keys.preferences(s),
  sessions: (s) => keys.sessions(s),
  blocked: (s) => keys.blocked(s),
  followRequests: (s) => keys.followRequests(s),
  platforms: (s) => keys.platforms(s),
  exploreHome: (s) => keys.exploreHome(s),
  exploreFriends: (s) => keys.exploreFriends(s),
  staffPost: (s) => keys.staffPost(s, 'p'),
  pendingVotes: (s) => keys.pendingVotes(s),
  gotyEdition: (s) => keys.gotyEdition(s),
  gotyCard: (s) => keys.gotyCard(s, 2026),
  goty: (s) => keys.goty(s, 2026),
  gotyPerson: (s) => keys.gotyPerson(s, 2026, 'user-2'),
  gotySearch: (s) => keys.gotySearch(s, 'hades', false),
  clubCards: (s) => keys.clubCards(s),
  meetingLists: (s) => keys.meetingLists(s),
  meetings: (s, clubId) => keys.meetings(s, clubId),
  retrospectiveYear: (s, clubId) => keys.retrospectiveYear(s, clubId, 2026),
  notifications: (s) => keys.notifications(s),
  notificationList: (s) => keys.notificationList(s),
  notificationSummary: (s) => keys.notificationSummary(s),
};

const byActiveClub: ReadonlySet<Name> = new Set<Name>([
  'discovery', 'catalog', 'similarGames', 'noteSnapshots', 'club', 'cycles', 'cycleArt', 'rankings', 'ranking', 'customGameIds', 'voteLimit', 'votePrivacy',
  'voteParticipation', 'classProgress', 'monthClosing', 'thread', 'members',
]);

const byClubArgument: ReadonlySet<Name> = new Set<Name>([
  'cyclePeriods', 'clubPicture', 'clubAppearance', 'clubSettings', 'inviteSetting', 'invites', 'clubPlan', 'purchases', 'clubModeration',
  'clubData', 'clubCycles', 'clubBadges', 'meetings', 'retrospectiveYear',
]);

const a = session('club-a');
const b = session('club-b');

test('every query key factory is listed here, so a new one must say how it depends on the club', () => {
  assert.deepEqual(Object.keys(build).sort(), Object.keys(keys).sort());
});

test('data read through the active club carries that club in its key, so switching club never shows the other club', () => {
  for (const name of byActiveClub) {
    assert.notDeepEqual(build[name](a, 'x'), build[name](b, 'x'), name);
    assert.ok(build[name](a, 'x').includes('club-a'), name);
  }
});

test('data of a named club carries that club, whatever club is active', () => {
  for (const name of byClubArgument) {
    assert.deepEqual(build[name](a, 'club-c'), build[name](b, 'club-c'), name);
    assert.notDeepEqual(build[name](a, 'club-c'), build[name](a, 'club-d'), name);
  }
});

test('data that does not depend on a club is shared across a club switch', () => {
  for (const name of Object.keys(build).filter((key): key is Name => key in keys)) {
    if (byActiveClub.has(name) || byClubArgument.has(name)) continue;
    assert.deepEqual(build[name](a, 'club-c'), build[name](b, 'club-d'), name);
  }
});

test('every key of one club sits under that club’s prefix, so one invalidation reaches all of it', () => {
  const prefix = keys.clubData(a, 'club-a');
  for (const name of ['club', 'cycles', 'ranking', 'customGameIds', 'members', 'thread'] as const) {
    assert.deepEqual(build[name](a, 'x').slice(0, prefix.length), [...prefix], name);
  }
  assert.deepEqual(keys.clubCycles(a, 'club-a').slice(0, prefix.length), [...prefix]);
});
