import type { Session } from '@supabase/supabase-js';
import type { DataSupabaseClient } from './supabase';

/**
 * TOTP two-step verification for the native app, mirroring the web (/conta/seguranca, /verificar).
 * The database enforces it: session_assured() refuses an aal1 token once the account has a verified
 * factor, so such a session must pass the challenge before anything else loads.
 */

type Mfa = DataSupabaseClient['auth']['mfa'];

export type MfaAssuranceClient = { auth: { mfa: Pick<Mfa, 'getAuthenticatorAssuranceLevel'> } };
export type MfaChallengeClient = { auth: { mfa: Pick<Mfa, 'listFactors' | 'challengeAndVerify'> } };
export type MfaManagementClient = {
  auth: Pick<DataSupabaseClient['auth'], 'refreshSession'> & { mfa: Pick<Mfa, 'listFactors' | 'enroll' | 'challengeAndVerify' | 'unenroll'> };
};

/**
 * `assured`: the token satisfies session_assured() (aal2, or no verified factor).
 * `mfa-required`: signed in with the password only while the account has a verified factor.
 * `signed-out`: no session.
 */
export type SessionAssurance = 'assured' | 'mfa-required' | 'signed-out';

type Levels = { currentLevel: string | null; nextLevel: string | null } | null | undefined;

export function assuranceFromLevels(levels: Levels): SessionAssurance {
  if (!levels?.currentLevel) return 'signed-out';
  return levels.nextLevel === 'aal2' && levels.currentLevel !== 'aal2' ? 'mfa-required' : 'assured';
}

function jwtLevel(accessToken: string): string | null {
  try {
    const part = accessToken.split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const payload = JSON.parse(atob(base64)) as { aal?: unknown };
    return typeof payload.aal === 'string' ? payload.aal : null;
  } catch {
    return null;
  }
}

/** The same rule supabase-js applies, read straight from a session object (no storage, no network). */
export function assuranceOfSession(session: Pick<Session, 'access_token' | 'user'> | null): SessionAssurance {
  if (!session) return 'signed-out';
  const verified = (session.user.factors ?? []).some(factor => factor.status === 'verified');
  const current = jwtLevel(session.access_token);
  // An unreadable token on an account with a factor goes to the challenge rather than in.
  return assuranceFromLevels({ currentLevel: current ?? 'aal1', nextLevel: verified ? 'aal2' : current ?? 'aal1' });
}

/**
 * Reads the stored session's level through supabase-js. When the read fails, falls back to the
 * session the caller already holds (the one an auth event delivered), failing closed.
 */
export async function readSessionAssurance(
  client: MfaAssuranceClient,
  session: Pick<Session, 'access_token' | 'user'> | null,
): Promise<SessionAssurance> {
  try {
    const { data, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (!error && data) {
      const assurance = assuranceFromLevels(data);
      // The stored session can lag behind the event's (or be gone mid sign-out): trust the event's.
      if (assurance !== 'signed-out' || !session) return assurance;
    }
  } catch {
    // fall through
  }
  return assuranceOfSession(session);
}

export class MfaError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'MfaError';
    this.code = code;
  }
}

export const MFA_MESSAGES = {
  invalid_code: 'Código inválido ou expirado. Confira o código atual do aplicativo e tente novamente.',
  code_format: 'Digite os seis dígitos do código.',
  expired: 'O código expirou. Digite o código que aparece agora no aplicativo.',
  rate_limited: 'Muitas tentativas seguidas. Espere um minuto e tente de novo.',
  factor_missing: 'Este autenticador não existe mais. Atualize a tela e tente de novo.',
  no_factor: 'Nenhum autenticador ativo foi encontrado nesta conta. Saia e entre novamente.',
  name_conflict: 'Já existe uma configuração com esse nome. Remova o autenticador pendente e tente de novo.',
  too_many: 'Você atingiu o limite de autenticadores. Remova um para adicionar outro.',
  insufficient_aal: 'Confirme sua identidade com o código do autenticador antes de continuar.',
  unavailable: 'A verificação em duas etapas está indisponível no momento. Tente mais tarde.',
  ip_mismatch: 'A verificação precisa terminar na mesma rede em que começou. Tente de novo.',
  session: 'Sua sessão expirou. Entre novamente.',
  network: 'Não foi possível conectar. Tente novamente.',
} as const;

const BY_CODE: Record<string, keyof typeof MFA_MESSAGES> = {
  mfa_verification_failed: 'invalid_code',
  mfa_verification_rejected: 'invalid_code',
  mfa_challenge_expired: 'expired',
  over_request_rate_limit: 'rate_limited',
  mfa_factor_not_found: 'factor_missing',
  mfa_factor_name_conflict: 'name_conflict',
  too_many_enrolled_mfa_factors: 'too_many',
  insufficient_aal: 'insufficient_aal',
  mfa_totp_enroll_not_enabled: 'unavailable',
  mfa_totp_verify_not_enabled: 'unavailable',
  mfa_ip_address_mismatch: 'ip_mismatch',
  session_not_found: 'session',
  session_expired: 'session',
  refresh_token_not_found: 'session',
  refresh_token_already_used: 'session',
  bad_jwt: 'session',
  no_authorization: 'session',
};

function field(error: unknown, name: string): unknown {
  return error && typeof error === 'object' && name in error ? (error as Record<string, unknown>)[name] : undefined;
}

/** Maps a GoTrue MFA error (code, status, message) to its key and Portuguese sentence. */
export function mfaError(error: unknown, fallback: string): MfaError {
  if (error instanceof MfaError) return error;
  const code = String(field(error, 'code') ?? field(error, 'error_code') ?? '');
  const key = BY_CODE[code];
  if (key) return new MfaError(code, MFA_MESSAGES[key]);
  const status = Number(field(error, 'status'));
  if (status === 429) return new MfaError('over_request_rate_limit', MFA_MESSAGES.rate_limited);
  const message = String(field(error, 'message') ?? '');
  const name = String(field(error, 'name') ?? '');
  if (/invalid totp code|invalid code/i.test(message)) return new MfaError('mfa_verification_failed', MFA_MESSAGES.invalid_code);
  if (/expired/i.test(message) && /challenge/i.test(message)) return new MfaError('mfa_challenge_expired', MFA_MESSAGES.expired);
  if (/rate limit|too many requests/i.test(message)) return new MfaError('over_request_rate_limit', MFA_MESSAGES.rate_limited);
  if (name === 'AuthRetryableFetchError' || /network|fetch|connect/i.test(message)) return new MfaError('network', MFA_MESSAGES.network);
  if (name === 'AuthSessionMissingError') return new MfaError('session_not_found', MFA_MESSAGES.session);
  return new MfaError(code || 'unknown', fallback);
}

/** Digits only, at most six: pasted "123 456" or "Código: 123-456" become "123456". */
export function normalizeTotpCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6);
}

export interface TotpFactorSummary {
  id: string;
  friendlyName: string;
  verified: boolean;
  createdAt: string;
}

function summaries(factors: Array<{ id: string; friendly_name?: string; factor_type: string; status: string; created_at: string }>): TotpFactorSummary[] {
  return factors
    .filter(factor => factor.factor_type === 'totp')
    .map(factor => ({
      id: factor.id,
      friendlyName: factor.friendly_name || 'Autenticador',
      verified: factor.status === 'verified',
      createdAt: factor.created_at,
    }));
}

/** The account's TOTP factors, verified and pending (listFactors reads the user from the server). */
export async function listTotpFactors(client: { auth: { mfa: Pick<Mfa, 'listFactors'> } }): Promise<TotpFactorSummary[]> {
  const { data, error } = await client.auth.mfa.listFactors();
  if (error || !data) throw mfaError(error, 'Não foi possível consultar os autenticadores.');
  return summaries(data.all);
}

function pad(value: number) {
  return String(value).padStart(2, '0');
}

/**
 * Names are unique per account. Same format as the web ("Clube do Jogo 2 · 23/11/26 14:05"),
 * with the number raised until it is free.
 */
export function totpFriendlyName(existingNames: readonly string[], verifiedCount: number, now: Date): string {
  const stamp = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${pad(now.getFullYear() % 100)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const taken = new Set(existingNames);
  for (let number = verifiedCount + 1; ; number += 1) {
    const name = `Clube do Jogo ${number} · ${stamp}`;
    if (!taken.has(name)) return name;
  }
}

export interface TotpEnrollment {
  factorId: string;
  friendlyName: string;
  secret: string;
  /** otpauth:// link that opens the authenticator app on the same device. */
  uri: string;
  /** SVG data URI, for a second device. */
  qrCode: string;
}

/**
 * Starts a TOTP setup. A setup abandoned before confirmation leaves an unverified factor behind;
 * it is removed first so the member can start over instead of hitting a name conflict.
 */
export async function startTotpEnrollment(client: MfaManagementClient, now: Date = new Date()): Promise<TotpEnrollment> {
  const fallback = 'Não foi possível iniciar a configuração. Tente novamente.';
  const { data: listed, error: listError } = await client.auth.mfa.listFactors();
  if (listError || !listed) throw mfaError(listError, fallback);
  const factors = summaries(listed.all);
  for (const factor of factors) {
    if (!factor.verified) await client.auth.mfa.unenroll({ factorId: factor.id }).catch(() => undefined);
  }
  const verified = factors.filter(factor => factor.verified);
  const friendlyName = totpFriendlyName(verified.map(factor => factor.friendlyName), verified.length, now);
  const { data, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName });
  if (error || !data || data.type !== 'totp') throw mfaError(error, fallback);
  return { factorId: data.id, friendlyName, secret: data.totp.secret, uri: data.totp.uri, qrCode: data.totp.qr_code };
}

async function verifyFactor(client: MfaChallengeClient, factorId: string, code: string, fallback: string) {
  const digits = normalizeTotpCode(code);
  if (digits.length !== 6) throw new MfaError('code_format', MFA_MESSAGES.code_format);
  const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code: digits });
  if (error) throw mfaError(error, fallback);
}

/** Confirms a new factor with its first code; the session becomes aal2. */
export function confirmTotpEnrollment(client: MfaChallengeClient, factorId: string, code: string): Promise<void> {
  return verifyFactor(client, factorId, code, 'Não foi possível confirmar o autenticador. Tente novamente.');
}

/** The verified factors a sign-in challenge can use, oldest first. */
export async function listChallengeFactors(client: MfaChallengeClient): Promise<TotpFactorSummary[]> {
  const factors = (await listTotpFactors(client)).filter(factor => factor.verified);
  return factors.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Answers the sign-in challenge; on success the session is aal2 and MFA_CHALLENGE_VERIFIED fires. */
export async function verifyTotpChallenge(client: MfaChallengeClient, factorId: string | null, code: string): Promise<void> {
  if (!factorId) throw new MfaError('no_factor', MFA_MESSAGES.no_factor);
  await verifyFactor(client, factorId, code, 'Não foi possível confirmar o código. Tente novamente.');
}

/**
 * Removes a factor (a verified one needs an aal2 session), then refreshes the session so the token
 * and its factor list match the server: removing the factor that signed this session in can drop it
 * to aal1, which the app then routes to the challenge of a remaining factor.
 */
export async function removeTotpFactor(client: MfaManagementClient, factorId: string): Promise<void> {
  const { error } = await client.auth.mfa.unenroll({ factorId });
  if (error) throw mfaError(error, 'Não foi possível remover o autenticador. Tente novamente.');
  await client.auth.refreshSession().catch(() => undefined);
}

/** Cancels a setup that was not confirmed. */
export async function cancelTotpEnrollment(client: MfaManagementClient, factorId: string): Promise<void> {
  const { error } = await client.auth.mfa.unenroll({ factorId });
  if (error) throw mfaError(error, 'Não foi possível cancelar a configuração. Tente novamente.');
}
