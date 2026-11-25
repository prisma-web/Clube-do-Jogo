import { MFA_MESSAGES, mfaError } from '@clube-do-jogo/data';

export const TOTP_RATE_LIMIT_COOLDOWN_MS = 60_000;

export interface TotpAttemptState {
  code: string;
  busy: boolean;
  rejectedCode: string;
  cooldownUntil: number;
  now: number;
}

export function canSubmitTotp(state: TotpAttemptState): boolean {
  return !state.busy
    && state.code.length === 6
    && state.code !== state.rejectedCode
    && state.now >= state.cooldownUntil;
}

export interface TotpFailure {
  message: string;
  rejectedCode: string;
  cooldownUntil: number;
  clearCode: boolean;
}

export function totpFailure(error: unknown, code: string, now: number, fallback: string): TotpFailure {
  const mapped = mfaError(error, fallback);
  switch (mapped.code) {
    case 'mfa_verification_failed':
    case 'mfa_verification_rejected':
    case 'mfa_challenge_expired':
      return { message: mapped.message, rejectedCode: code, cooldownUntil: 0, clearCode: true };
    case 'over_request_rate_limit':
      return { message: MFA_MESSAGES.rate_limited, rejectedCode: '', cooldownUntil: now + TOTP_RATE_LIMIT_COOLDOWN_MS, clearCode: false };
    default:
      return { message: mapped.message, rejectedCode: '', cooldownUntil: 0, clearCode: false };
  }
}

export function cooldownSeconds(cooldownUntil: number, now: number): number {
  return Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
}
