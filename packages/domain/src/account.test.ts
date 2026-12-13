import assert from 'node:assert/strict';
import test from 'node:test';
import { accountDeletionRefusal, GOOGLE_ACCOUNT_DELETION } from './account';

test('accountDeletionRefusal tells an owner to hand the club over', () => {
  const refusal = { code: 'P0001', message: 'Transfer club ownership before deleting the account: clube', details: null, hint: null };
  assert.equal(accountDeletionRefusal(400, refusal), GOOGLE_ACCOUNT_DELETION.owner);
});

test('accountDeletionRefusal falls back to a retry message', () => {
  assert.equal(accountDeletionRefusal(400, { message: 'something else' }), GOOGLE_ACCOUNT_DELETION.failed);
  assert.equal(accountDeletionRefusal(502, { error: 'upstream_unavailable' }), GOOGLE_ACCOUNT_DELETION.failed);
  assert.equal(accountDeletionRefusal(503, null), GOOGLE_ACCOUNT_DELETION.failed);
});
