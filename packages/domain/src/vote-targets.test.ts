import assert from 'node:assert/strict';
import test from 'node:test';
import { OPEN_VOTE_PRIVACY, type VotePrivacy } from './vote-privacy';
import {
  addToVoteOutcomeForError,
  addToVoteState,
  addToVoteTarget,
  canAddToVote,
  initialAddToVoteSelection,
  knownAddToVoteOutcome,
  voteLimitFromCapabilities,
  voteMonthForCycle,
  type AddToVoteTarget,
} from './vote-targets';

const revealed: VotePrivacy = { secret: true, state: 'revealed', cycleId: 'c1', voteMonth: '2026-12' };

function target(overrides: Partial<AddToVoteTarget> = {}): AddToVoteTarget {
  return { clubId: 'a', voteMonth: '2026-12', myChoice: null, wouldPlayUsed: 0, voteLimit: null, locked: false, ...overrides };
}

test('the vote month is the month after the active cycle', () => {
  assert.equal(voteMonthForCycle('2026-11'), '2026-12');
  assert.equal(voteMonthForCycle('2026-12'), '2027-01');
  assert.equal(voteMonthForCycle(null), null);
});

test('only a positive finite capability is a vote limit', () => {
  assert.equal(voteLimitFromCapabilities(3), 3);
  assert.equal(voteLimitFromCapabilities('2'), 2);
  assert.equal(voteLimitFromCapabilities(0), null);
  assert.equal(voteLimitFromCapabilities(null), null);
  assert.equal(voteLimitFromCapabilities('ilimitado'), null);
});

test('a target reads my vote on the game and counts my other Jogaria votes', () => {
  const read = addToVoteTarget({
    clubId: 'a',
    gameId: 'hades',
    activeCycleMonth: '2026-11',
    privacy: OPEN_VOTE_PRIVACY,
    maxVotesPerMember: 3,
    myVotes: [
      { game_id: 'hades', choice: 'neutral' },
      { game_id: 'celeste', choice: 'would_play' },
      { game_id: 'tunic', choice: 'would_play' },
      { game_id: 'inside', choice: 'would_not_play' },
    ],
  });
  assert.deepEqual(read, { clubId: 'a', voteMonth: '2026-12', myChoice: 'neutral', wouldPlayUsed: 2, voteLimit: 3, locked: false });
});

test('revealed votes lock only the month they were revealed for', () => {
  const base = { clubId: 'a', gameId: 'hades', privacy: revealed, maxVotesPerMember: null, myVotes: [] };
  assert.equal(addToVoteTarget({ ...base, activeCycleMonth: '2026-11' }).locked, true);
  assert.equal(addToVoteTarget({ ...base, activeCycleMonth: '2026-12' }).locked, false);
  assert.equal(addToVoteTarget({ ...base, activeCycleMonth: null }).locked, false);
});

test('the state explains why a club cannot take the game', () => {
  assert.equal(addToVoteState(target()), 'open');
  assert.equal(addToVoteState(target({ voteMonth: null })), 'closed');
  assert.equal(addToVoteState(target({ locked: true, myChoice: 'would_play' })), 'locked');
  assert.equal(addToVoteState(target({ myChoice: 'would_not_play', voteLimit: 1, wouldPlayUsed: 1 })), 'voted');
  assert.equal(addToVoteState(target({ voteLimit: 2, wouldPlayUsed: 2 })), 'limit');
  assert.equal(addToVoteState(target({ voteLimit: 2, wouldPlayUsed: 1 })), 'open');
  assert.equal(canAddToVote(target({ voteLimit: 2, wouldPlayUsed: 1 })), true);
  assert.equal(canAddToVote(target({ myChoice: 'would_play' })), false);
});

test('a club that cannot take the game already has its outcome', () => {
  assert.equal(knownAddToVoteOutcome('open'), null);
  assert.equal(knownAddToVoteOutcome('voted'), 'already');
  assert.equal(knownAddToVoteOutcome('limit'), 'limit');
  assert.equal(knownAddToVoteOutcome('closed'), 'blocked');
  assert.equal(knownAddToVoteOutcome('locked'), 'blocked');
});

test('server refusals become outcomes', () => {
  assert.equal(addToVoteOutcomeForError('23505'), 'already');
  assert.equal(addToVoteOutcomeForError('vote_limit_reached'), 'limit');
  assert.equal(addToVoteOutcomeForError('votes_revealed'), 'blocked');
  assert.equal(addToVoteOutcomeForError('cycle_closed'), 'blocked');
  assert.equal(addToVoteOutcomeForError('42501'), 'blocked');
  assert.equal(addToVoteOutcomeForError('PGRST301'), 'failed');
  assert.equal(addToVoteOutcomeForError('57014'), 'failed');
  assert.equal(addToVoteOutcomeForError(undefined), 'failed');
});

test('the current club starts selected when it can take the game', () => {
  const targets = [target({ clubId: 'a' }), target({ clubId: 'b' }), target({ clubId: 'c', voteMonth: null })];
  assert.deepEqual(initialAddToVoteSelection(targets, 'b'), ['b']);
  assert.deepEqual(initialAddToVoteSelection(targets, 'c'), []);
  assert.deepEqual(initialAddToVoteSelection(targets, null), []);
  assert.deepEqual(initialAddToVoteSelection([target({ clubId: 'a' }), target({ clubId: 'b', myChoice: 'neutral' })], null), ['a']);
});
