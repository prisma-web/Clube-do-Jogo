import assert from 'node:assert/strict';
import test from 'node:test';
import { OPEN_VOTE_PRIVACY, parseVotePrivacy, privacyForMonth, votesHidden, votesLocked } from './vote-privacy';

test('parseVotePrivacy reads the club_vote_privacy payload', () => {
  assert.deepEqual(parseVotePrivacy({ secret: true, state: 'hidden', cycle_id: 'c1', vote_month: '2026-12' }), {
    secret: true,
    state: 'hidden',
    cycleId: 'c1',
    voteMonth: '2026-12',
  });
});

test('parseVotePrivacy falls back to an open ballot on anything unknown', () => {
  assert.deepEqual(parseVotePrivacy(null), OPEN_VOTE_PRIVACY);
  assert.equal(parseVotePrivacy({ secret: true, state: 'sealed' }).state, 'open');
});

test('hidden ballots hide votes, revealed ballots lock them', () => {
  assert.equal(votesHidden({ state: 'hidden' }), true);
  assert.equal(votesLocked({ state: 'hidden' }), false);
  assert.equal(votesHidden({ state: 'revealed' }), false);
  assert.equal(votesLocked({ state: 'revealed' }), true);
  assert.equal(votesHidden(null), false);
});

test('privacyForMonth opens every month other than the current ballot', () => {
  const privacy = parseVotePrivacy({ secret: true, state: 'hidden', cycle_id: 'c1', vote_month: '2026-12' });
  assert.equal(privacyForMonth(privacy, '2026-12').state, 'hidden');
  assert.equal(privacyForMonth(privacy, '2026-11').state, 'open');
});
