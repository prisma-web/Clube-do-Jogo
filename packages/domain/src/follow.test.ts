import assert from 'node:assert/strict';
import test from 'node:test';
import { followState, personFollowState, toggledFollowState, withFollowState } from './follow';

test('following wins over a request, and a request wins over a locked profile', () => {
  assert.equal(followState({ following: true, requested: true, locked: true }), 'following');
  assert.equal(followState({ following: false, requested: true, locked: true }), 'requested');
  assert.equal(followState({ following: false, locked: true }), 'locked');
  assert.equal(followState({ following: false }), 'open');
});

test('one press follows an open profile, asks a locked one, and takes either back', () => {
  assert.equal(toggledFollowState('open', false), 'following');
  assert.equal(toggledFollowState('locked', true), 'requested');
  assert.equal(toggledFollowState('requested', true), 'locked');
  assert.equal(toggledFollowState('following', false), 'open');
  assert.equal(toggledFollowState('following', true), 'locked', 'following a locked profile again needs a new request');
});

test('people from a server without locked profiles are open or followed', () => {
  assert.equal(personFollowState({ i_follow: false }), 'open');
  assert.equal(personFollowState({ i_follow: true }), 'following');
  assert.deepEqual(withFollowState({ i_follow: false, profile_locked: true }, 'requested'), {
    i_follow: false,
    profile_locked: true,
    follow_requested: true,
  });
});
