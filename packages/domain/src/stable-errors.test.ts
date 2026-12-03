import assert from 'node:assert/strict';
import test from 'node:test';
import { LIMIT_MESSAGES, stableError, stableErrorKey } from './stable-errors';

test('reads the stable key and Portuguese hint of a rule error', () => {
  assert.deepEqual(stableError({ code: 'P0001', message: 'meeting_time_past', hint: 'Escolha uma data no futuro.' }),
    { key: 'meeting_time_past', text: 'Escolha uma data no futuro.', kind: 'rule' });
  assert.equal(stableErrorKey({ code: 'P0001', message: 'invite_banned', hint: null }), 'invite_banned');
  assert.equal(stableError({ code: 'P0001', message: 'Too many comments' }), null, 'free text is not a stable key');
});

test('maps named limits and permission errors', () => {
  const limit = stableError({ code: '23514', message: 'new row for relation "club_meeting_rsvps" violates check constraint "club_meeting_rsvps_reason_limit"' });
  assert.deepEqual(limit, { key: 'club_meeting_rsvps_reason_limit', text: LIMIT_MESSAGES.club_meeting_rsvps_reason_limit, kind: 'limit' });
  assert.equal(stableError({ code: '23514', message: 'violates check constraint "something_else"' }), null);
  assert.equal(stableError({ code: '42501', message: 'Membership required' })?.kind, 'forbidden');
  assert.equal(stableError(null), null);
  assert.equal(stableError({ code: 'PGRST301', message: 'JWT expired' }), null);
});
