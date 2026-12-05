import assert from 'node:assert/strict';
import test from 'node:test';
import { rankingGroups } from './ranking-view';
import type { RankingItem } from './types';
import { collapsedMembersFromParam, collapsedMembersParam, everyMemberCollapsed, justFinishedVoting, parseVoteParticipation, participationSections, toggleAllMembersCollapsed, toggleMemberCollapsed, unvotedGroups } from './voting-progress';

function item(id: string, votedByMe: boolean, totalPoints: number): RankingItem {
  return {
    game: { id, title: id, duration_hours: 4, image_url: null, description: '' },
    addedAt: '2026-12-01T00:00:00.000Z',
    choiceCounts: { would_play: 0, neutral: 0, would_not_play: 0 },
    choiceProfiles: { would_play: [], neutral: [], would_not_play: [] },
    myChoice: null,
    votesCount: 0,
    completedCount: 0,
    voters: [],
    completedBy: [],
    playtimePoints: 0,
    ratingMultiplier: 0,
    totalPoints,
    legacyTotalPoints: totalPoints,
    votedByMe,
    completedByMe: false,
    inBacklog: false,
  };
}

test('the unvoted filter keeps each placement and drops groups with nothing left', () => {
  const groups = rankingGroups([item('first', true, 9), item('second', false, 5), item('third', true, 1)], 'ranking');
  assert.deepEqual(unvotedGroups(groups).map(group => [group.placement, group.items.map(entry => entry.game.id)]), [[2, ['second']]]);
});

test('finishing is announced only when my last pending vote is cast on the same ballot', () => {
  const pending = { ballot: 'a', total: 2, voted: 1, pending: 1 };
  const done = { ballot: 'a', total: 2, voted: 2, pending: 0 };
  assert.equal(justFinishedVoting(pending, done), true);
  assert.equal(justFinishedVoting(null, done), false);
  assert.equal(justFinishedVoting(done, done), false);
  assert.equal(justFinishedVoting({ ...pending, ballot: 'b' }, done), false);
  assert.equal(justFinishedVoting(pending, { ballot: 'a', total: 1, voted: 1, pending: 0 }), false);
});

test('participation lists members with pending games apart from those done', () => {
  const sections = participationSections(parseVoteParticipation({
    vote_month: '2027-01',
    games: [{ id: 'g1', title: 'Celeste', image_url: null }],
    members: [
      { id: 'u1', name: 'Ana', missing_game_ids: [] },
      { id: 'u2', name: 'Bia', missing_game_ids: ['g1'] },
    ],
  }));
  assert.deepEqual(sections.pending.map(entry => [entry.member.name, entry.games.map(game => game.title)]), [['Bia', ['Celeste']]]);
  assert.deepEqual(sections.done.map(member => member.name), ['Ana']);
});

test('members collapse one by one, and the shared toggle collapses all until every one is collapsed', () => {
  const { pending } = participationSections(parseVoteParticipation({
    vote_month: '2027-01',
    games: [{ id: 'g1', title: 'Celeste', image_url: null }],
    members: [
      { id: 'u1', name: 'Ana', missing_game_ids: ['g1'] },
      { id: 'u2', name: 'Bia', missing_game_ids: ['g1'] },
    ],
  }));
  let collapsed: ReadonlySet<string> = new Set();
  assert.equal(everyMemberCollapsed(pending, collapsed), false);
  collapsed = toggleMemberCollapsed(collapsed, 'u1');
  assert.deepEqual([...collapsed], ['u1']);
  assert.equal(everyMemberCollapsed(pending, collapsed), false);
  collapsed = toggleAllMembersCollapsed(pending, collapsed);
  assert.deepEqual([...collapsed].sort(), ['u1', 'u2']);
  assert.equal(everyMemberCollapsed(pending, collapsed), true);
  collapsed = toggleAllMembersCollapsed(pending, collapsed);
  assert.equal(collapsed.size, 0);
  assert.equal(toggleMemberCollapsed(toggleMemberCollapsed(collapsed, 'u2'), 'u2').size, 0);
  assert.equal(everyMemberCollapsed([], new Set()), false);
});

test('collapsed members survive a round trip through the address', () => {
  assert.equal(collapsedMembersParam(new Set()), null);
  const param = collapsedMembersParam(new Set(['u2', 'u1']));
  assert.equal(param, 'u1,u2');
  assert.deepEqual([...collapsedMembersFromParam(param)], ['u1', 'u2']);
  assert.equal(collapsedMembersFromParam(null).size, 0);
  assert.equal(collapsedMembersFromParam('').size, 0);
  assert.deepEqual([...collapsedMembersFromParam('u1,,u3,')], ['u1', 'u3']);
});
