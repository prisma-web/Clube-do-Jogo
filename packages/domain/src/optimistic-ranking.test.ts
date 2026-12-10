import assert from 'node:assert/strict';
import test from 'node:test';
import { demoGames } from './demo';
import {
  applyMyVote,
  compareRankingItems,
  isNewVote,
  optimisticRanking,
  rankingLeaderId,
  revertVote,
  unvotedRankingItem,
} from './ranking';
import type { RankingItem, VoteChoice, VoteParticipant } from './types';

const me: VoteParticipant = { id: 'me', name: 'Eu', avatar_url: null, reason: null, reasonText: null };
const bia: VoteParticipant = { id: 'bia', name: 'Marina Costa', avatar_url: null, reason: null, reasonText: null };
const caio: VoteParticipant = { id: 'caio', name: 'Caio Nunes', avatar_url: null, reason: null, reasonText: null };
const addedAt = '2026-11-01T00:00:00.000Z';

function row(index: number, votes: ReadonlyArray<[VoteParticipant, VoteChoice]>): RankingItem {
  let item = unvotedRankingItem(demoGames[index], addedAt);
  for (const [voter, choice] of votes) item = applyMyVote(item, voter, choice, 'preference');
  const mine = votes.find(([voter]) => voter.id === me.id)?.[1] ?? null;
  return { ...item, myChoice: mine, votedByMe: mine !== null, myReason: null, myReasonText: null };
}

function hiddenRow(index: number): RankingItem {
  return unvotedRankingItem(demoGames[index], addedAt);
}

test('an unvoted item starts empty and takes the game playtime and rating', () => {
  const game = demoGames[0];
  const item = unvotedRankingItem(game, addedAt);
  assert.equal(item.addedAt, addedAt);
  assert.deepEqual(item.choiceCounts, { would_play: 0, neutral: 0, would_not_play: 0 });
  assert.equal(item.votesCount, 0);
  assert.equal(item.myChoice, null);
  assert.equal(item.ratingMultiplier, Number(game.average_rating ?? 50) / 100);
  assert.equal(unvotedRankingItem({ ...game, average_rating: null }, addedAt).ratingMultiplier, 0.5);
  assert.equal(unvotedRankingItem({ ...game, duration_hours: null }, addedAt).playtimePoints, 1);
});

test('a vote on a ranked game moves my choice and re-sorts the ranking', () => {
  const leader = row(1, [[bia, 'would_play'], [caio, 'would_play']]);
  const second = row(2, [[bia, 'would_play']]);
  const next = optimisticRanking([leader, second], { gameId: second.game.id, choice: 'would_play' }, me, 'preference');
  assert.deepEqual(next, [...next].sort(compareRankingItems));
  const voted = next.find(item => item.game.id === second.game.id);
  assert.equal(voted?.myChoice, 'would_play');
  assert.equal(voted?.choiceCounts.would_play, 2);
  assert.equal(voted?.votedByMe, true);
  assert.equal(next.length, 2);
});

test('removing the last vote drops that row and keeps every other row', () => {
  const mine = row(1, [[me, 'would_play']]);
  const theirs = row(2, [[bia, 'neutral']]);
  const next = optimisticRanking([mine, theirs], { gameId: mine.game.id, choice: null }, me, 'preference');
  assert.deepEqual(next.map(item => item.game.id), [theirs.game.id]);
});

test('removing my vote keeps a row that still has other votes', () => {
  const shared = row(1, [[bia, 'would_play'], [me, 'would_play']]);
  const [next] = optimisticRanking([shared], { gameId: shared.game.id, choice: null }, me, 'preference');
  assert.equal(next.votesCount, 1);
  assert.equal(next.myChoice, null);
});

test('with secret voting hidden, an emptied row stays because counts are not known', () => {
  const hidden = { ...hiddenRow(1), myChoice: 'neutral' as const, votedByMe: true };
  const next = optimisticRanking([hidden], { gameId: hidden.game.id, choice: null }, me, 'preference', { keepEmpty: true });
  assert.deepEqual(next.map(item => item.game.id), [hidden.game.id]);
  assert.equal(next[0].myChoice, null);
});

test('a vote never drops untouched rows, even rows without counted votes', () => {
  const untouched = hiddenRow(3);
  const voted = row(1, [[bia, 'would_play']]);
  const next = optimisticRanking([untouched, voted], { gameId: voted.game.id, choice: 'neutral' }, me, 'preference');
  assert.ok(next.some(item => item.game.id === untouched.game.id));
});

test('voting on a game outside the ranking adds it with the given time', () => {
  const existing = row(2, [[bia, 'neutral']]);
  const game = demoGames[3];
  const next = optimisticRanking([existing], { gameId: game.id, game, choice: 'would_play', addedAt: '2026-12-10T12:00:00.000Z' }, me, 'preference');
  assert.deepEqual(next.map(item => item.game.id), [game.id, existing.game.id]);
  assert.equal(next[0].addedAt, '2026-12-10T12:00:00.000Z');
  assert.equal(next[0].myChoice, 'would_play');
});

test('a "Não jogaria" keeps my reason on the row; other choices clear it', () => {
  const target = row(1, [[bia, 'would_play']]);
  const reasoned = { ...me, reason: 'too_long' as const, reasonText: 'Longo demais' };
  const [no] = optimisticRanking([target], { gameId: target.game.id, choice: 'would_not_play' }, reasoned, 'preference');
  assert.equal(no.myReason, 'too_long');
  assert.equal(no.myReasonText, 'Longo demais');
  const [yes] = optimisticRanking([no], { gameId: target.game.id, choice: 'would_play' }, reasoned, 'preference');
  assert.equal(yes.myReason, null);
});

test('without the game object an unknown vote, or an unknown removal, leaves the ranking unchanged', () => {
  const existing = row(2, [[bia, 'would_play']]);
  assert.deepEqual(optimisticRanking([existing], { gameId: 'unknown', choice: 'would_play' }, me, 'preference'), [existing]);
  assert.deepEqual(optimisticRanking([existing], { gameId: 'unknown', choice: null, game: demoGames[4] }, me, 'preference'), [existing]);
});

test('revert puts back only the voted row and keeps concurrent changes to the others', () => {
  const before = row(1, [[bia, 'would_play'], [me, 'neutral']]);
  const other = row(2, [[bia, 'would_play']]);
  const applied = optimisticRanking([before, other], { gameId: before.game.id, choice: 'would_play' }, me, 'preference');
  const concurrent = applied.map(item => item.game.id === other.game.id ? applyMyVote(item, caio, 'would_play', 'preference') : item);
  const reverted = revertVote(concurrent, before.game.id, before);
  assert.deepEqual(reverted.find(item => item.game.id === before.game.id), before);
  assert.equal(reverted.find(item => item.game.id === other.game.id)?.choiceCounts.would_play, 2);
});

test('reverting a game that was not in the ranking removes it', () => {
  const existing = row(2, [[bia, 'neutral']]);
  const game = demoGames[3];
  const added = optimisticRanking([existing], { gameId: game.id, game, choice: 'would_play', addedAt }, me, 'preference');
  assert.deepEqual(revertVote(added, game.id, undefined), [existing]);
});

test('only a brand-new vote counts as new for the threshold push', () => {
  const mine = row(1, [[bia, 'would_play'], [me, 'neutral']]);
  const unvoted = row(2, [[bia, 'would_play']]);
  assert.equal(isNewVote([mine, unvoted], { gameId: mine.game.id, choice: 'would_play' }), false);
  assert.equal(isNewVote([mine, unvoted], { gameId: unvoted.game.id, choice: 'would_play' }), true);
  assert.equal(isNewVote([mine, unvoted], { gameId: 'outside', choice: 'neutral' }), true);
  assert.equal(isNewVote([mine, unvoted], { gameId: unvoted.game.id, choice: null }), false);
  assert.equal(isNewVote(undefined, { gameId: 'outside', choice: 'would_play' }), true);
});

test('the leader is the first item by ranking order, whatever the list order', () => {
  const first = row(1, [[bia, 'would_play'], [caio, 'would_play']]);
  const second = row(2, [[bia, 'would_play']]);
  assert.equal(rankingLeaderId([second, first]), first.game.id);
  assert.equal(rankingLeaderId([]), null);
});
