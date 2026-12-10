import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesKeyPrefix, queryInvalidations, queryKeys, queryPrefixes } from './query-keys';

test('diary keys keep the strings the web used', () => {
  const d = queryKeys.diary;
  assert.equal(d.logs('u1'), 'diary:logs:u1');
  assert.equal(d.shelves('u1'), 'diary:shelves:u1');
  assert.equal(d.favorites('u1'), 'diary:favorites:u1');
  assert.equal(d.lists('u1'), 'diary:lists:u1');
  assert.equal(d.list('l1'), 'diary:list:l1');
  assert.equal(d.stats('u1'), 'diary:stats:u1');
  assert.equal(d.people('u1', 'followers'), 'diary:people:followers:u1');
  assert.equal(d.people('u1', 'following'), 'diary:people:following:u1');
  assert.equal(d.registros('g1'), 'diary:registros:g1');
  assert.equal(d.followedRegistros('g1'), 'diary:followed-registros:g1');
  assert.equal(d.notedGames('u1'), 'diary:noted-games:u1');
  assert.equal(d.noteTimes('g1'), 'diary:note-times:g1');
  assert.equal(d.gameClubs('g1'), 'diary:game-clubs:g1');
  assert.equal(d.gameLists('g1'), 'diary:game-lists:g1');
  assert.equal(d.publicProfile('u1'), 'profile:public:u1');
  assert.equal(d.publicProfile(''), 'profile:public:');
  assert.equal(d.favorite('g1'), 'diary:favorite:g1');
  assert.equal(d.follows, 'diary:follows');
  assert.equal(d.followRequests, 'diary:follow-requests');
  assert.equal(d.visibility, 'diary:visibility');
  assert.equal(d.platforms, 'diary:platforms');
});

test('diary preview prefixes the audience code', () => {
  assert.equal(queryKeys.diary.preview({ follower: true }, 'diary:logs:u1'), 'preview:seguidor:diary:logs:u1');
  assert.equal(queryKeys.diary.preview({ follower: false }, 'diary:logs:u1'), 'preview:publico:diary:logs:u1');
});

test('club, meeting and conversation keys', () => {
  assert.equal(queryKeys.thread('cycle', 't1'), 'thread:cycle:t1');
  assert.equal(queryKeys.thread('meeting', 'none'), 'thread:meeting:none');
  assert.equal(queryKeys.clubMembers, 'club-members');
  assert.equal(queryKeys.clubMembersByRole(true), 'club-members:true');
  assert.equal(queryKeys.invites, 'club-invites');
  assert.equal(queryKeys.inviteSetting, 'club-invite-setting');
  assert.equal(queryKeys.invitePreview('abc', 'u1'), 'invite-preview:abc:u1');
  assert.equal(queryKeys.invitePreview('abc', null), 'invite-preview:abc:anon');
  assert.equal(queryKeys.invitePreview(undefined, null), 'invite-preview:undefined:anon');
  assert.equal(queryKeys.notifications, 'notifications');
  assert.equal(queryKeys.meetings, 'meetings');
  assert.equal(queryKeys.meeting('m1'), 'meeting:m1');
  assert.equal(queryKeys.homeMeetings('c1'), 'home-meetings:c1');
  assert.equal(queryKeys.homeMeetings(undefined), 'home-meetings:undefined');
  assert.equal(queryKeys.clubCards(['a', 'b']), 'club-cards:a,b');
  assert.equal(queryKeys.clubCards([]), 'club-cards:');
  assert.equal(queryKeys.clubModeration(false), 'club-moderation:false');
  assert.equal(queryKeys.clubPlan, 'club-plan');
  assert.equal(queryKeys.purchases('c1'), 'purchases:c1');
});

test('per-member and per-game keys', () => {
  assert.equal(queryKeys.clubBadges(false, 'u1', 3), 'club-badges:false:u1:3');
  assert.equal(queryKeys.clubBadges(true, undefined, 0), 'club-badges:true::0');
  assert.equal(queryKeys.monthClosing(false, 'u1', '2026-12', 2), 'month-closing:false:u1:2026-12:2');
  assert.equal(queryKeys.monthClosing(true, null, null, 0), 'month-closing:true::null:0');
  assert.equal(queryKeys.classProgress('g1', undefined), 'class-progress:g1:live');
  assert.equal(queryKeys.classProgress('g1', ''), 'class-progress:g1:live');
  assert.equal(queryKeys.classProgress('g1', '2026-11'), 'class-progress:g1:2026-11');
  assert.equal(queryKeys.game('g1'), 'game:g1');
  assert.equal(queryKeys.gameMugshots('g1'), 'game-mugshots:g1');
  assert.equal(queryKeys.userPlatforms('u1'), 'user-platforms:u1');
  assert.equal(queryKeys.userPlatforms(null), 'user-platforms:null');
  assert.equal(queryKeys.discoverHasRated, 'discover:has-rated');
});

test('profile and account keys', () => {
  assert.equal(queryKeys.profileGames('p1', null, true), 'profile-games:p1:in');
  assert.equal(queryKeys.profileGames('p1', undefined, false), 'profile-games:p1:out');
  assert.equal(queryKeys.profileGames('p1', { follower: true }, true), 'profile-games:p1:como:seguidor');
  assert.equal(queryKeys.profileShowcase('p1'), 'profile:showcase:p1');
  assert.equal(queryKeys.profileBlocked('p1'), 'profile:blocked:p1');
  assert.equal(queryKeys.profileClubs('p1'), 'profile:clubs:p1');
  assert.equal(queryKeys.accountPreferences('u1'), 'account:preferences:u1');
  assert.equal(queryKeys.accountPreferences(undefined), 'account:preferences:undefined');
  assert.equal(queryKeys.retrospective(2026, 'u1', false), 'retrospective:2026:u1:false');
  assert.equal(queryKeys.retrospective(2026, null, true), 'retrospective:2026:null:true');
});

test('explore and search keys', () => {
  assert.equal(queryKeys.exploreHome, 'explore-home');
  assert.equal(queryKeys.exploreFriends, 'explore-friends');
  assert.equal(queryKeys.staffPost('s1'), 'staff-post:s1');
  assert.equal(queryKeys.searchAll(true, 'zelda'), 'search-all:true:zelda');
  assert.equal(queryKeys.searchLists('zelda', undefined, '2020', 'recent'), 'search-lists:zelda:undefined:2020:recent');
  assert.equal(queryKeys.searchPeople('ana'), 'search-people:ana');
  assert.equal(queryKeys.suggestedPeople, 'suggested-people');
  assert.equal(queryKeys.discover(['zelda', 'rated', undefined, 'rpg']), 'discover:zelda:rated::rpg');
});

test('voting, notes and goty keys', () => {
  assert.equal(queryKeys.ranking('2026-12', false, 'u1'), 'ranking:2026-12:false:u1');
  assert.equal(queryKeys.ranking('2026-12', true, undefined), 'ranking:2026-12:true:undefined');
  assert.equal(queryKeys.gameOfMonth('2026-12'), 'game-of-month:2026-12');
  assert.equal(queryKeys.votePrivacy('u1'), 'vote-privacy:u1');
  assert.equal(queryKeys.votePrivacy(undefined), 'vote-privacy:undefined');
  assert.equal(queryKeys.voteParticipation('2026-12', 'u1'), 'vote-participation:2026-12:u1');
  assert.equal(queryKeys.pendingVotes('u1'), 'pending-votes:u1');
  assert.equal(queryKeys.cycleNoteSnapshots('u1', '2026-11', 'g1'), 'cycle-note-snapshots:u1:2026-11:g1');
  assert.equal(queryKeys.notesCyclePeriods('g1', ['b', 'a']), 'notes-cycle-periods:g1:a,b');
  assert.equal(queryKeys.goty(2026), 'goty:2026');
  assert.equal(queryKeys.gotyEdition, 'goty-edition');
  assert.equal(queryKeys.gotyPerson(2026, null), 'goty-person:2026:null');
  assert.equal(queryKeys.gotyPerson(2026, 'u1'), 'goty-person:2026:u1');
  assert.equal(queryKeys.gotyCard(2026), 'goty-card:2026');
  assert.equal(queryKeys.gotyCard(undefined), 'goty-card:undefined');
});

test('invalidation sets', () => {
  assert.deepEqual(queryInvalidations.afterRegistroSaved('u1'), ['class-progress:', 'club-badges:', 'explore-friends', 'diary:stats:u1']);
  assert.deepEqual(queryInvalidations.afterStatsChanged(), ['club-badges:']);
  assert.deepEqual(queryInvalidations.afterFollowChanged(), ['explore-friends']);
  assert.deepEqual(queryInvalidations.afterBlockChanged(), ['explore-']);
  assert.deepEqual(queryInvalidations.afterPrivacyChanged('u1'), ['profile:public:u1', 'diary:follows']);
  assert.deepEqual(queryInvalidations.afterFollowRequestAnswered(), ['diary:follows']);
  assert.equal(queryPrefixes.classProgress, 'class-progress:');
  assert.equal(queryPrefixes.explore, 'explore-');
});

test('matchesKeyPrefix tests the raw part of a scoped key at its start only', () => {
  assert.equal(matchesKeyPrefix('acc:club:explore-friends', 'explore-'), true);
  assert.equal(matchesKeyPrefix('acc:club:explore-home', 'explore-friends'), false);
  assert.equal(matchesKeyPrefix('acc:club:diary:stats:u1', 'diary:stats:u1'), true);
  assert.equal(matchesKeyPrefix('acc:club:diary:stats:u1', 'stats:'), false);
  assert.equal(matchesKeyPrefix('explore-friends:club:other', 'explore-'), false);
  assert.equal(matchesKeyPrefix('acc:club:anything', ''), true);
  assert.equal(matchesKeyPrefix('acc:club', ''), true);
  assert.equal(matchesKeyPrefix('acc:club', 'club'), false);
});
