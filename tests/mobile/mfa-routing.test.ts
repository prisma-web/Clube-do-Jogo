import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  captureNavIntent,
  clearNavIntent,
  decideRootNavigation,
  MFA_ROUTE,
  peekNavIntent,
} from '../../apps/mobile/src/lib/nav-intent';
import { shouldHydrateAuthSession } from '../../apps/mobile/src/state/auth-lifecycle';
import {
  canSubmitTotp,
  cooldownSeconds,
  TOTP_RATE_LIMIT_COOLDOWN_MS,
  totpFailure,
} from '../../apps/mobile/src/features/security/totp-flow';
import { MFA_MESSAGES } from '../../packages/data/src/mfa';

afterEach(() => clearNavIntent());

test('a session waiting on the code goes to the challenge from anywhere, and stays there', () => {
  for (const pathname of ['/', '/login', '/auth/callback', '/jogo-do-mes']) {
    assert.deepEqual(decideRootNavigation({
      ready: true, userId: null, settledUserId: undefined, pathname, pendingIntent: null, mfaPending: true,
    }), { type: 'open-verify' }, pathname);
  }
  assert.deepEqual(decideRootNavigation({
    ready: true, userId: null, settledUserId: null, pathname: MFA_ROUTE, pendingIntent: null, mfaPending: true,
  }), { type: 'none' });
  // Nothing is decided while the session is still loading.
  assert.deepEqual(decideRootNavigation({
    ready: false, userId: null, settledUserId: null, pathname: '/login', pendingIntent: null, mfaPending: true,
  }), { type: 'none' });
});

test('a deep link waits through the challenge and opens once the code is accepted', () => {
  captureNavIntent('clubedojogo://jogos/game-42');
  const intent = peekNavIntent();
  // Challenge pending: the intent is neither opened nor dropped (a signed-out state would clear it
  // when a settled identity existed).
  assert.deepEqual(decideRootNavigation({
    ready: true, userId: null, settledUserId: 'user-a', pathname: MFA_ROUTE, pendingIntent: intent, mfaPending: true,
  }), { type: 'none' });
  // Verified: the account loads under a not-yet-settled identity and the intent opens.
  assert.deepEqual(decideRootNavigation({
    ready: true, userId: 'user-a', settledUserId: null, pathname: '/', pendingIntent: intent, mfaPending: false,
  }), { type: 'open-intent', intent: { pathname: '/(app)/jogos/[id]', params: { id: 'game-42' } } });
  // Without a deep link it opens the club home.
  assert.deepEqual(decideRootNavigation({
    ready: true, userId: 'user-a', settledUserId: null, pathname: '/', pendingIntent: null,
  }), { type: 'open-home' });
});

test('crossing the two-step boundary rehydrates; repeated events on either side do not', () => {
  const signedIn = { ready: true, userId: 'user-a', isDemo: false, mfaUserId: null };
  const waiting = { ready: true, userId: null, isDemo: false, mfaUserId: 'user-a' };
  // Signed in with the password, factor on the account → challenge.
  assert.equal(shouldHydrateAuthSession('user-a', { ready: true, userId: null, isDemo: false }, true), true);
  // Token refresh while waiting: same state.
  assert.equal(shouldHydrateAuthSession('user-a', waiting, true), false);
  // MFA_CHALLENGE_VERIFIED: load the account.
  assert.equal(shouldHydrateAuthSession('user-a', waiting, false), true);
  // Token refresh of an assured session: nothing to do.
  assert.equal(shouldHydrateAuthSession('user-a', signedIn, false), false);
  // A factor verified elsewhere (or the one this session used removed): back to the challenge.
  assert.equal(shouldHydrateAuthSession('user-a', signedIn, true), true);
  // Signing out from the challenge.
  assert.equal(shouldHydrateAuthSession(null, waiting, false), true);
  // Another account.
  assert.equal(shouldHydrateAuthSession('user-b', waiting, true), true);
});

test('a code submits once with six digits, never twice while busy, and not again after a refusal', () => {
  const base = { code: '123456', busy: false, rejectedCode: '', cooldownUntil: 0, now: 1_000 };
  assert.equal(canSubmitTotp(base), true);
  assert.equal(canSubmitTotp({ ...base, code: '12345' }), false);
  assert.equal(canSubmitTotp({ ...base, busy: true }), false);
  assert.equal(canSubmitTotp({ ...base, rejectedCode: '123456' }), false);
  assert.equal(canSubmitTotp({ ...base, rejectedCode: '654321' }), true);
  assert.equal(canSubmitTotp({ ...base, cooldownUntil: 2_000 }), false);
  assert.equal(canSubmitTotp({ ...base, cooldownUntil: 1_000 }), true);
});

test('a wrong code is cleared and remembered; a rate limit pauses for a minute; a network error keeps the code', () => {
  const now = 10_000;
  assert.deepEqual(
    totpFailure({ code: 'mfa_verification_failed', status: 422, message: 'Invalid TOTP code entered' }, '111111', now, 'Falhou.'),
    { message: MFA_MESSAGES.invalid_code, rejectedCode: '111111', cooldownUntil: 0, clearCode: true },
  );
  assert.deepEqual(
    totpFailure({ code: 'over_request_rate_limit', status: 429 }, '111111', now, 'Falhou.'),
    { message: MFA_MESSAGES.rate_limited, rejectedCode: '', cooldownUntil: now + TOTP_RATE_LIMIT_COOLDOWN_MS, clearCode: false },
  );
  assert.deepEqual(
    totpFailure({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 }, '111111', now, 'Falhou.'),
    { message: MFA_MESSAGES.network, rejectedCode: '', cooldownUntil: 0, clearCode: false },
  );
  assert.deepEqual(
    totpFailure(new Error('???'), '111111', now, 'Falhou.'),
    { message: 'Falhou.', rejectedCode: '', cooldownUntil: 0, clearCode: false },
  );
  assert.equal(cooldownSeconds(now + 59_001, now), 60);
  assert.equal(cooldownSeconds(now - 1, now), 0);
});
