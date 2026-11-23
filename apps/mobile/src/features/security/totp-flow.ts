import { MFA_MESSAGES, mfaError } from '@clube-do-jogo/data';

/** GoTrue limits verification attempts per window; waiting a minute is what it asks for. */
export const TOTP_RATE_LIMIT_COOLDOWN_MS = 60_000;

export interface TotpAttemptState {
  code: string;
  busy: boolean;
  /** The last code the server refused: typing (or autofilling) it again does not resend it. */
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
  /** A refused code is cleared so the next one can be typed or autofilled at once. */
  clearCode: boolean;
}

/** What the screen shows and blocks after a failed verification. */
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
      // Format, network or session problems: the same code may be retried.
      return { message: mapped.message, rejectedCode: '', cooldownUntil: 0, clearCode: false };
  }
}

export function cooldownSeconds(cooldownUntil: number, now: number): number {
  return Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
}
