import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authStorageKey, canRestoreOptimistically, isTransientSignOut, readStoredAuthUser } from '../../apps/mobile/src/boot/session-restore';

function jwt(payload: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'ES256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

function storedSession({ aal = 'aal1', factors = [] as Array<{ status: string }>, userId = 'user-1', expiresAt = 1_700_000_000 } = {}) {
  return JSON.stringify({
    access_token: jwt({ sub: userId, aal, exp: expiresAt }),
    refresh_token: 'refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    user: { id: userId, aud: 'authenticated', email: 'membro@example.com', factors },
  });
}

test('the storage key matches the one supabase-js derives from the project URL', () => {
  assert.equal(authStorageKey('https://qyfksjbfyzgnwdgvacls.supabase.co'), 'sb-qyfksjbfyzgnwdgvacls-auth-token');
  assert.equal(authStorageKey('http://127.0.0.1:54321'), 'sb-127-auth-token');
});

test('an expired stored session still names its user without any network call', () => {
  assert.deepEqual(readStoredAuthUser(storedSession({ expiresAt: 1 })), { userId: 'user-1', assured: true });
});

test('a member with a verified factor is restored only after the second step', () => {
  assert.deepEqual(readStoredAuthUser(storedSession({ factors: [{ status: 'verified' }] })), { userId: 'user-1', assured: false });
  assert.deepEqual(readStoredAuthUser(storedSession({ aal: 'aal2', factors: [{ status: 'verified' }] })), { userId: 'user-1', assured: true });
  assert.deepEqual(readStoredAuthUser(storedSession({ factors: [{ status: 'unverified' }] })), { userId: 'user-1', assured: true });
});

test('the legacy wrapped format is read too', () => {
  const wrapped = JSON.stringify({ currentSession: JSON.parse(storedSession({ userId: 'user-2' })), expiresAt: 1 });
  assert.deepEqual(readStoredAuthUser(wrapped), { userId: 'user-2', assured: true });
});

test('missing or broken storage never restores anyone', () => {
  assert.equal(readStoredAuthUser(null), null);
  assert.equal(readStoredAuthUser(''), null);
  assert.equal(readStoredAuthUser('{not json'), null);
  assert.equal(readStoredAuthUser('null'), null);
  assert.equal(readStoredAuthUser(JSON.stringify({ access_token: 'x', user: { id: 'u' } })), null);
  assert.equal(readStoredAuthUser(JSON.stringify({ access_token: 'x', refresh_token: 'y', user: {} })), null);
});

test('the optimistic start needs an assured session, a snapshot and no real start yet', () => {
  const assured = { userId: 'user-1', assured: true };
  assert.equal(canRestoreOptimistically(assured, true, false), true);
  assert.equal(canRestoreOptimistically(assured, false, false), false);
  assert.equal(canRestoreOptimistically(assured, true, true), false);
  assert.equal(canRestoreOptimistically({ userId: 'user-1', assured: false }, true, false), false);
  assert.equal(canRestoreOptimistically(null, true, false), false);
});

test('a null session is transient while the same member is still stored', () => {
  const stored = { userId: 'user-1', assured: true };
  assert.equal(isTransientSignOut('user-1', false, stored), true);
  assert.equal(isTransientSignOut('user-1', false, null), false);
  assert.equal(isTransientSignOut('user-1', false, { userId: 'user-2', assured: true }), false);
  assert.equal(isTransientSignOut(null, false, stored), false);
  assert.equal(isTransientSignOut('user-1', true, stored), false);
});
