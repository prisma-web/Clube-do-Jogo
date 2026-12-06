import assert from 'node:assert/strict';
import test from 'node:test';
import { allVoted, everyoneVoted, parsePendingVotes, parseVoteParticipation, pendingVotingItems, unvotedItems, votingProgress } from './voting-progress';

const item = (id: string, votedByMe: boolean, addedAt: string) => ({ game: { id }, votedByMe, addedAt });

test('votingProgress counts what I still have to vote on', () => {
  const items = [item('a', true, '2026-12-01'), item('b', false, '2026-12-02'), item('c', false, '2026-12-03')];
  assert.deepEqual(votingProgress(items), { total: 3, voted: 1, pending: 2 });
  assert.equal(allVoted(votingProgress(items)), false);
  assert.equal(allVoted(votingProgress([item('a', true, '2026-12-01')])), true);
  assert.equal(allVoted(votingProgress([])), false);
  assert.deepEqual(unvotedItems(items).map(entry => entry.game.id), ['b', 'c']);
});

test('pendingVotingItems lists the newest unvoted games, skipping answered ones', () => {
  const items = [item('a', false, '2026-12-01'), item('b', false, '2026-12-03'), item('c', true, '2026-12-04'), item('d', false, '2026-12-02')];
  assert.deepEqual(pendingVotingItems(items).map(entry => entry.game.id), ['b', 'd', 'a']);
  assert.deepEqual(pendingVotingItems(items, ['b'], 1).map(entry => entry.game.id), ['d']);
});

test('parseVoteParticipation reads club_vote_participation', () => {
  const participation = parseVoteParticipation({
    vote_month: '2027-01',
    games: [{ id: 'g1', title: 'Celeste', image_url: null }, { title: 'sem id' }],
    members: [
      { id: 'u1', name: 'Carla', avatar_url: null, avatar_crop: { x: 10, y: 20, zoom: 2 }, role: 'member', missing_game_ids: ['g1'] },
      { id: 'u2', name: null, role: 'owner', missing_game_ids: [] },
    ],
  });
  assert.equal(participation.voteMonth, '2027-01');
  assert.deepEqual(participation.games, [{ id: 'g1', title: 'Celeste', image_url: null }]);
  assert.deepEqual(participation.members[0].missingGameIds, ['g1']);
  assert.deepEqual(participation.members[0].avatar_crop, { x: 10, y: 20, zoom: 2 });
  assert.equal(participation.members[1].name, 'Membro');
  assert.equal(everyoneVoted(participation), false);
  assert.equal(everyoneVoted({ ...participation, members: participation.members.slice(1) }), true);
  assert.deepEqual(parseVoteParticipation(null), { voteMonth: null, games: [], members: [] });
});

test('parsePendingVotes keeps clubs with games left to vote and drops broken rows', () => {
  const rows = parsePendingVotes([
    { club_id: 'c1', club_name: 'Clube indie', club_slug: 'indie', vote_month: '2026-12', pending: 2, total: 5 },
    { club_id: 'c2', club_name: 'Clube retrô', club_slug: 'retro', vote_month: '2026-12', pending: 0, total: 7 },
    { club_id: 'c3', club_slug: 'sem-nome', vote_month: '2026-12', pending: 1, total: 1 },
    { club_name: 'Sem id', club_slug: 'x', vote_month: '2026-12', pending: 3, total: 3 },
    'lixo',
  ]);
  assert.deepEqual(rows, [
    { clubId: 'c1', clubName: 'Clube indie', clubSlug: 'indie', voteMonth: '2026-12', pending: 2, total: 5 },
    { clubId: 'c3', clubName: 'Clube', clubSlug: 'sem-nome', voteMonth: '2026-12', pending: 1, total: 1 },
  ]);
  assert.deepEqual(parsePendingVotes(null), []);
});
