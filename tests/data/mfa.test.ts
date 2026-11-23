import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assuranceFromLevels,
  assuranceOfSession,
  listChallengeFactors,
  MFA_MESSAGES,
  MfaError,
  mfaError,
  normalizeTotpCode,
  readSessionAssurance,
  removeTotpFactor,
  startTotpEnrollment,
  totpFriendlyName,
  verifyTotpChallenge,
  type MfaAssuranceClient,
  type MfaChallengeClient,
  type MfaManagementClient,
} from '../../packages/data/src/mfa';

function token(payload: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256' })}.${encode(payload)}.signature`;
}

type FakeFactor = { id: string; friendly_name?: string; factor_type: string; status: string; created_at: string };

function session(aal: string, factors: FakeFactor[]) {
  return { access_token: token({ aal, sub: 'user-1' }), user: { id: 'user-1', factors } } as unknown as Parameters<typeof assuranceOfSession>[0];
}

const verifiedFactor: FakeFactor = { id: 'f-1', friendly_name: 'Clube do Jogo 1 · 01/11/26 10:00', factor_type: 'totp', status: 'verified', created_at: '2026-11-01T10:00:00Z' };

test('a password-only session of an account with a verified factor must pass the challenge', () => {
  assert.equal(assuranceFromLevels({ currentLevel: 'aal1', nextLevel: 'aal2' }), 'mfa-required');
  assert.equal(assuranceFromLevels({ currentLevel: 'aal2', nextLevel: 'aal2' }), 'assured');
  assert.equal(assuranceFromLevels({ currentLevel: 'aal1', nextLevel: 'aal1' }), 'assured');
  assert.equal(assuranceFromLevels({ currentLevel: null, nextLevel: null }), 'signed-out');
  assert.equal(assuranceFromLevels(null), 'signed-out');
});

test('the session object answers the same way supabase-js does', () => {
  assert.equal(assuranceOfSession(session('aal1', [verifiedFactor])), 'mfa-required');
  assert.equal(assuranceOfSession(session('aal2', [verifiedFactor])), 'assured');
  assert.equal(assuranceOfSession(session('aal1', [{ ...verifiedFactor, status: 'unverified' }])), 'assured');
  assert.equal(assuranceOfSession(session('aal1', [])), 'assured');
  assert.equal(assuranceOfSession(null), 'signed-out');
  // An unreadable token with a verified factor fails closed (to the challenge).
  const broken = { access_token: 'not-a-jwt', user: { id: 'user-1', factors: [verifiedFactor] } } as unknown as Parameters<typeof assuranceOfSession>[0];
  assert.equal(assuranceOfSession(broken), 'mfa-required');
});

test('reading the level falls back to the event session when supabase-js cannot answer', async () => {
  const client = (result: unknown, fail = false) => ({
    auth: { mfa: { getAuthenticatorAssuranceLevel: async () => { if (fail) throw new Error('storage'); return result; } } },
  }) as unknown as MfaAssuranceClient;
  const pending = session('aal1', [verifiedFactor]);
  assert.equal(await readSessionAssurance(client({ data: { currentLevel: 'aal1', nextLevel: 'aal2' }, error: null }), pending), 'mfa-required');
  assert.equal(await readSessionAssurance(client({ data: { currentLevel: 'aal2', nextLevel: 'aal2' }, error: null }), pending), 'assured');
  assert.equal(await readSessionAssurance(client({ data: null, error: new Error('x') }), pending), 'mfa-required');
  assert.equal(await readSessionAssurance(client(null, true), pending), 'mfa-required');
  // Storage already empty (sign-out race) while the event still carries a session.
  assert.equal(await readSessionAssurance(client({ data: { currentLevel: null, nextLevel: null }, error: null }), pending), 'mfa-required');
  assert.equal(await readSessionAssurance(client({ data: { currentLevel: null, nextLevel: null }, error: null }), null), 'signed-out');
});

test('GoTrue MFA errors become Portuguese sentences with stable codes', () => {
  const cases: Array<[unknown, string, string]> = [
    [{ code: 'mfa_verification_failed', message: 'Invalid TOTP code entered', status: 422 }, 'mfa_verification_failed', MFA_MESSAGES.invalid_code],
    [{ message: 'Invalid TOTP code entered', status: 422 }, 'mfa_verification_failed', MFA_MESSAGES.invalid_code],
    [{ code: 'mfa_challenge_expired', status: 422 }, 'mfa_challenge_expired', MFA_MESSAGES.expired],
    [{ code: 'over_request_rate_limit', status: 429 }, 'over_request_rate_limit', MFA_MESSAGES.rate_limited],
    [{ status: 429, message: 'Too Many Requests' }, 'over_request_rate_limit', MFA_MESSAGES.rate_limited],
    [{ code: 'mfa_factor_name_conflict', status: 422 }, 'mfa_factor_name_conflict', MFA_MESSAGES.name_conflict],
    [{ code: 'too_many_enrolled_mfa_factors', status: 422 }, 'too_many_enrolled_mfa_factors', MFA_MESSAGES.too_many],
    [{ code: 'insufficient_aal', status: 401 }, 'insufficient_aal', MFA_MESSAGES.insufficient_aal],
    [{ code: 'mfa_factor_not_found', status: 404 }, 'mfa_factor_not_found', MFA_MESSAGES.factor_missing],
    [{ code: 'mfa_totp_verify_not_enabled', status: 422 }, 'mfa_totp_verify_not_enabled', MFA_MESSAGES.unavailable],
    [{ code: 'session_not_found', status: 403 }, 'session_not_found', MFA_MESSAGES.session],
    [{ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 }, 'network', MFA_MESSAGES.network],
    [{ name: 'AuthSessionMissingError', message: 'Auth session missing!' }, 'session_not_found', MFA_MESSAGES.session],
    [new Error('boom'), 'unknown', 'Fallback.'],
  ];
  for (const [error, code, message] of cases) {
    const mapped = mfaError(error, 'Fallback.');
    assert.equal(mapped.code, code, JSON.stringify(error));
    assert.equal(mapped.message, message, JSON.stringify(error));
  }
  const own = new MfaError('code_format', MFA_MESSAGES.code_format);
  assert.equal(mfaError(own, 'Fallback.'), own);
});

test('pasted and autofilled codes keep only six digits', () => {
  assert.equal(normalizeTotpCode('123 456'), '123456');
  assert.equal(normalizeTotpCode('Código: 123-456'), '123456');
  assert.equal(normalizeTotpCode('1234567'), '123456');
  assert.equal(normalizeTotpCode('12a'), '12');
  assert.equal(normalizeTotpCode('１２３'), '');
});

test('friendly names follow the web format and never repeat', () => {
  const now = new Date(2026, 10, 23, 9, 5);
  assert.equal(totpFriendlyName([], 0, now), 'Clube do Jogo 1 · 23/11/26 09:05');
  assert.equal(totpFriendlyName(['Clube do Jogo 2 · 23/11/26 09:05'], 1, now), 'Clube do Jogo 3 · 23/11/26 09:05');
  assert.equal(
    totpFriendlyName(['Clube do Jogo 2 · 23/11/26 09:05', 'Clube do Jogo 3 · 23/11/26 09:05'], 1, now),
    'Clube do Jogo 4 · 23/11/26 09:05',
  );
});

function managementClient(factors: FakeFactor[]) {
  const calls: string[] = [];
  const client = {
    auth: {
      refreshSession: async () => { calls.push('refresh'); return { data: {}, error: null }; },
      mfa: {
        listFactors: async () => ({ data: { all: factors, totp: factors.filter(f => f.status === 'verified'), phone: [], webauthn: [] }, error: null }),
        unenroll: async ({ factorId }: { factorId: string }) => { calls.push(`unenroll:${factorId}`); return { data: { id: factorId }, error: null }; },
        enroll: async (params: { friendlyName: string }) => {
          calls.push(`enroll:${params.friendlyName}`);
          return { data: { id: 'new', type: 'totp', friendly_name: params.friendlyName, totp: { secret: 'ABCD', uri: 'otpauth://totp/x?secret=ABCD', qr_code: 'data:image/svg+xml;utf-8,<svg/>' } }, error: null };
        },
        challengeAndVerify: async (params: { factorId: string; code: string }) => {
          calls.push(`verify:${params.factorId}:${params.code}`);
          return params.code === '000000'
            ? { data: null, error: { code: 'mfa_verification_failed', status: 422, message: 'Invalid TOTP code entered' } }
            : { data: {}, error: null };
        },
      },
    },
  };
  return { client: client as unknown as MfaManagementClient & MfaChallengeClient, calls };
}

test('enrolling removes abandoned setups first and names the factor after the verified ones', async () => {
  const pending: FakeFactor = { id: 'p-1', friendly_name: 'Clube do Jogo 2 · 22/11/26 08:00', factor_type: 'totp', status: 'unverified', created_at: '2026-11-22T08:00:00Z' };
  const { client, calls } = managementClient([verifiedFactor, pending]);
  const enrollment = await startTotpEnrollment(client, new Date(2026, 10, 23, 9, 5));
  assert.deepEqual(calls, ['unenroll:p-1', 'enroll:Clube do Jogo 2 · 23/11/26 09:05']);
  assert.deepEqual(enrollment, {
    factorId: 'new',
    friendlyName: 'Clube do Jogo 2 · 23/11/26 09:05',
    secret: 'ABCD',
    uri: 'otpauth://totp/x?secret=ABCD',
    qrCode: 'data:image/svg+xml;utf-8,<svg/>',
  });
});

test('the challenge checks the code format locally and maps a wrong code', async () => {
  const { client, calls } = managementClient([verifiedFactor]);
  assert.deepEqual((await listChallengeFactors(client)).map(f => f.id), ['f-1']);
  await assert.rejects(verifyTotpChallenge(client, 'f-1', '12 34'), (error: MfaError) => error.code === 'code_format');
  await assert.rejects(verifyTotpChallenge(client, null, '123456'), (error: MfaError) => error.code === 'no_factor');
  await assert.rejects(verifyTotpChallenge(client, 'f-1', '000000'), (error: MfaError) => error.code === 'mfa_verification_failed' && error.message === MFA_MESSAGES.invalid_code);
  await verifyTotpChallenge(client, 'f-1', '123 456');
  assert.deepEqual(calls, ['verify:f-1:000000', 'verify:f-1:123456']);
});

test('removing a factor refreshes the session so its level and factor list match the server', async () => {
  const { client, calls } = managementClient([verifiedFactor]);
  await removeTotpFactor(client, 'f-1');
  assert.deepEqual(calls, ['unenroll:f-1', 'refresh']);
});
