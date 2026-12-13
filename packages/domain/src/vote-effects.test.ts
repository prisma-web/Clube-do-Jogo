import assert from 'node:assert/strict';
import test from 'node:test';
import { demoGames } from './demo';
import { applyMyVote, optimisticRanking, unvotedRankingItem } from './ranking';
import type { RankingItem, VoteParticipant } from './types';
import { rankedVoteEffects, voteSideEffects } from './vote-effects';

const me: VoteParticipant = { id: 'me', name: 'Eu', avatar_url: null };
const bia: VoteParticipant = { id: 'bia', name: 'Marina Costa', avatar_url: null };
const clubId = '00000000-0000-4000-8000-0000000000c1';
const voteMonth = '2027-01';

function ranked(index: number, voters: number): RankingItem {
  let item = unvotedRankingItem(demoGames[index], '2026-11-01T00:00:00.000Z');
  for (let n = 0; n < voters; n++) item = applyMyVote(item, { ...bia, id: `voter-${n}` }, 'would_play', 'preference');
  return { ...item, myChoice: null, votedByMe: false };
}

const leader = ranked(1, 2);
const runnerUp = ranked(2, 1);
const previous = [leader, runnerUp];

test('a first vote that takes the lead asks for the leader push, then the threshold push', () => {
  const next = optimisticRanking(previous, { gameId: runnerUp.game.id, choice: 'would_play' }, me, 'preference');
  assert.deepEqual(
    voteSideEffects({ clubId, voteMonth, gameId: runnerUp.game.id, choice: 'would_play', previousChoice: null, ranking: { previous, next, hidden: false } }),
    [
      { kind: 'ranking-leader', clubId, voteMonth, previousLeaderId: leader.game.id, leaderId: runnerUp.game.id },
      { kind: 'voting-threshold', clubId, voteMonth, gameId: runnerUp.game.id },
    ],
  );
});

test('a vote that keeps the visible leader asks for no leader push', () => {
  const next = optimisticRanking(previous, { gameId: leader.game.id, choice: 'neutral' }, me, 'preference');
  assert.deepEqual(
    voteSideEffects({ clubId, voteMonth, gameId: leader.game.id, choice: 'neutral', previousChoice: 'would_play', ranking: { previous, next, hidden: false } }),
    [],
  );
  const empty: RankingItem[] = [];
  assert.deepEqual(
    voteSideEffects({ clubId, voteMonth, gameId: 'g', choice: null, previousChoice: 'neutral', ranking: { previous: empty, next: empty, hidden: false } }),
    [],
  );
});

test('changing or removing an existing vote is not a new vote for the threshold', () => {
  assert.deepEqual(voteSideEffects({ clubId, voteMonth, gameId: 'g', choice: 'would_play', previousChoice: 'neutral' }), []);
  assert.deepEqual(voteSideEffects({ clubId, voteMonth, gameId: 'g', choice: null, previousChoice: 'would_play' }), []);
});

test('hidden secret voting never asks for the leader push, which would reveal the order', () => {
  const next = optimisticRanking(previous, { gameId: runnerUp.game.id, choice: 'would_play' }, me, 'preference', { keepEmpty: true });
  assert.deepEqual(
    voteSideEffects({ clubId, voteMonth, gameId: runnerUp.game.id, choice: 'would_play', previousChoice: null, ranking: { previous, next, hidden: true } }),
    [{ kind: 'voting-threshold', clubId, voteMonth, gameId: runnerUp.game.id }],
  );
});

test('without a ranking (adding from a game page) only the threshold push is asked', () => {
  assert.deepEqual(
    voteSideEffects({ clubId, voteMonth, gameId: 'hades', choice: 'would_play', previousChoice: null }),
    [{ kind: 'voting-threshold', clubId, voteMonth, gameId: 'hades' }],
  );
});

test('emptying the ranking reports no leader', () => {
  const only = [ranked(1, 0)];
  const mine = optimisticRanking(only, { gameId: only[0].game.id, choice: 'would_play' }, me, 'preference');
  const cleared = optimisticRanking(mine, { gameId: only[0].game.id, choice: null }, me, 'preference');
  assert.deepEqual(
    voteSideEffects({ clubId, voteMonth, gameId: only[0].game.id, choice: null, previousChoice: 'would_play', ranking: { previous: mine, next: cleared, hidden: false } }),
    [{ kind: 'ranking-leader', clubId, voteMonth, previousLeaderId: only[0].game.id, leaderId: null }],
  );
});

test('a deck vote builds its effects context from the ranking it was cast on', () => {
  const context = rankedVoteEffects(previous, { gameId: runnerUp.game.id, choice: 'would_play' }, me, 'preference', false);
  const voted = optimisticRanking(previous, { gameId: runnerUp.game.id, choice: 'would_play' }, me, 'preference');
  assert.equal(context.previousChoice, null);
  assert.deepEqual(context.ranking?.next, voted);
  assert.deepEqual(
    voteSideEffects({ clubId, voteMonth, gameId: runnerUp.game.id, choice: 'would_play', ...context }).map(effect => effect.kind),
    ['ranking-leader', 'voting-threshold'],
  );
  const changed = rankedVoteEffects(voted, { gameId: runnerUp.game.id, choice: 'neutral' }, me, 'preference', true);
  assert.equal(changed.previousChoice, 'would_play');
  assert.equal(changed.ranking?.hidden, true);
  assert.ok(changed.ranking?.next.some(item => item.game.id === runnerUp.game.id), 'a hidden ballot keeps the game listed');
});
