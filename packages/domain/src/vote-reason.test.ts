import assert from 'node:assert/strict';
import { test } from 'node:test';
import { voteReasonAnswer, voteReasonNeedsText } from './vote-reason';

test('a preset reason is a complete answer on its own and drops any typed text', () => {
  assert.equal(voteReasonNeedsText('too_long'), false);
  assert.deepEqual(voteReasonAnswer('too_long', 'sobrou'), { reason: 'too_long', text: null });
});

test('"other" is only an answer once it has text', () => {
  assert.equal(voteReasonNeedsText('other'), true);
  assert.equal(voteReasonAnswer('other', '   '), null);
  assert.deepEqual(voteReasonAnswer('other', '  muito grind '), { reason: 'other', text: 'muito grind' });
});
