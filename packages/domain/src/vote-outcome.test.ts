import assert from 'node:assert/strict';
import test from 'node:test';
import { demoGames } from './demo';
import { applyMyVote, unvotedRankingItem } from './ranking';
import type { RankingItem, VoteParticipant } from './types';
import { applyVoteOutcome, parseVoteOutcome } from './vote-outcome';

const bia: VoteParticipant = { id: 'bia', name: 'Marina Costa', avatar_url: null };

function ranked(index: number, yes: number): RankingItem {
  let item = unvotedRankingItem(demoGames[index], '2026-11-01T00:00:00.000Z');
  for (let n = 0; n < yes; n++) item = applyMyVote(item, { ...bia, id: `voter-${n}` }, 'would_play', 'preference');
  return item;
}

test('parses what cast_vote returns and rejects anything else', () => {
  const gameId = demoGames[0].id;
  assert.deepEqual(parseVoteOutcome({
    game_id: gameId, vote_month: '2027-01', privacy: 'open', my_choice: 'would_play',
    counts: { would_play: 2, neutral: 0, would_not_play: 1 }, leader_id: gameId,
  }), { gameId, voteMonth: '2027-01', privacy: 'open', myChoice: 'would_play', counts: { would_play: 2, neutral: 0, would_not_play: 1 }, leaderId: gameId });
  assert.deepEqual(parseVoteOutcome({ game_id: gameId, vote_month: '2027-01', privacy: 'hidden', my_choice: null, counts: null, leader_id: null }),
    { gameId, voteMonth: '2027-01', privacy: 'hidden', myChoice: null, counts: null, leaderId: null });
  assert.equal(parseVoteOutcome(null), null);
  assert.equal(parseVoteOutcome({ game_id: gameId, vote_month: '2027-01', privacy: 'weird' }), null);
  assert.equal(parseVoteOutcome({ game_id: gameId, vote_month: '2027-01', privacy: 'open', counts: { would_play: -1, neutral: 0, would_not_play: 0 } })?.counts, null);
});

test('server counts replace the cached ones and re-rank the ballot, without touching voter lists', () => {
  const first = ranked(0, 2);
  const second = ranked(1, 1);
  const outcome = parseVoteOutcome({
    game_id: second.game.id, vote_month: '2027-01', privacy: 'open', my_choice: 'would_play',
    counts: { would_play: 4, neutral: 1, would_not_play: 0 }, leader_id: second.game.id,
  })!;
  const next = applyVoteOutcome([first, second], outcome, 'preference');
  assert.deepEqual(next.map(item => item.game.id), [second.game.id, first.game.id]);
  assert.deepEqual(next[0].choiceCounts, { would_play: 4, neutral: 1, would_not_play: 0 });
  assert.equal(next[0].totalPoints, 4);
  assert.equal(next[0].votesCount, 5);
  assert.equal(next[0].choiceProfiles.would_play.length, 1);
});

test('a hidden outcome or an unknown game leaves the ranking as it was', () => {
  const items = [ranked(0, 2), ranked(1, 1)];
  const hidden = parseVoteOutcome({ game_id: items[1].game.id, vote_month: '2027-01', privacy: 'hidden', my_choice: 'neutral', counts: null, leader_id: null })!;
  assert.deepEqual(applyVoteOutcome(items, hidden, 'preference'), items);
  const unknown = parseVoteOutcome({ game_id: demoGames[5].id, vote_month: '2027-01', privacy: 'open', my_choice: 'neutral', counts: { would_play: 9, neutral: 0, would_not_play: 0 }, leader_id: null })!;
  assert.deepEqual(applyVoteOutcome(items, unknown, 'preference'), items);
});
