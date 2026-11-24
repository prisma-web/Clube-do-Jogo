// Club invites: link token and/or short code (docs/phase2-backend-contract.md, "Convites").
// The same normalization runs in the database (normalize_invite_code); keep both in step.

/** Crockford base32: no I, L, O or U. */
export const INVITE_CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const INVITE_CODE_LENGTH = 8;

const CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * What a person typed, as the canonical code: upper case, spaces and hyphens removed,
 * O read as 0 and I/L as 1. Null when it is not a complete, valid code.
 */
export function normalizeInviteCode(raw: string): string | null {
  const code = raw.replace(/[\s-]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
  return CODE_PATTERN.test(code) ? code : null;
}

/** `K7QXM2PA` -> `K7QX-M2PA`. Anything that is not a valid code comes back unchanged. */
export function formatInviteCode(code: string): string {
  const normalized = normalizeInviteCode(code);
  return normalized ? `${normalized.slice(0, 4)}-${normalized.slice(4)}` : code;
}

/**
 * Display value for a code field while the person types: valid characters only, upper case,
 * hyphen after the fourth, at most `XXXX-XXXX`.
 */
export function maskInviteCodeInput(raw: string): string {
  const typed = raw.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-HJKMNP-TV-Z]/g, '').slice(0, INVITE_CODE_LENGTH);
  return typed.length > 4 ? `${typed.slice(0, 4)}-${typed.slice(4)}` : typed;
}

export function isInviteToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}

export type InviteInput = { kind: 'token' | 'code'; value: string };

/**
 * Reads a pasted invite: a link (`…/convite/<token>`), a bare token or a code. The value is what
 * `preview_club_invite` / `redeem_club_invite` expect. Null when it is none of them.
 */
export function parseInviteInput(raw: string): InviteInput | null {
  const text = raw.trim();
  const fromLink = /\/convite\/([A-Za-z0-9_-]{43})(?:[/?#]|$)/.exec(text)?.[1];
  if (fromLink) return { kind: 'token', value: fromLink };
  if (isInviteToken(text)) return { kind: 'token', value: text };
  const code = normalizeInviteCode(text);
  return code ? { kind: 'code', value: code } : null;
}

/** Validity choices of the invite sheet, in seconds for `create_club_invite.expires_in` (null = never). */
export const INVITE_EXPIRY_OPTIONS: ReadonlyArray<{ seconds: number | null; label: string }> = [
  { seconds: 1800, label: '30 minutos' },
  { seconds: 3600, label: '1 hora' },
  { seconds: 21600, label: '6 horas' },
  { seconds: 43200, label: '12 horas' },
  { seconds: 86400, label: '1 dia' },
  { seconds: 604800, label: '7 dias' },
  { seconds: null, label: 'Nunca' },
];
export const DEFAULT_INVITE_EXPIRY_SECONDS = 604800;

/** Use choices for `create_club_invite.max_uses` (null = unlimited). */
export const INVITE_USE_OPTIONS: ReadonlyArray<{ uses: number | null; label: string }> = [
  { uses: 1, label: '1 uso' },
  { uses: 5, label: '5 usos' },
  { uses: 10, label: '10 usos' },
  { uses: 25, label: '25 usos' },
  { uses: 50, label: '50 usos' },
  { uses: 100, label: '100 usos' },
  { uses: null, label: 'Ilimitado' },
];

export type InviteStatus = 'active' | 'expired' | 'exhausted' | 'revoked';

/** Same rule as `list_club_invites`: revoked, then expired, then used up. */
export function inviteStatus(
  invite: { revoked_at: string | null; expires_at: string | null; max_uses: number | null; uses: number },
  now: Date = new Date(),
): InviteStatus {
  if (invite.revoked_at) return 'revoked';
  if (invite.expires_at && Date.parse(invite.expires_at) <= now.getTime()) return 'expired';
  if (invite.max_uses !== null && invite.uses >= invite.max_uses) return 'exhausted';
  return 'active';
}

export interface InvitePerson {
  name: string;
  avatar_url: string | null;
  avatar_crop?: { x: number; y: number; zoom: number } | null;
}

/** `create_club_invite` result. `token` and `code` exist only in this response. */
export interface CreatedClubInvite {
  id: string;
  token: string;
  path: string;
  code: string | null;
  code_display: string | null;
  expires_at: string | null;
  max_uses: number | null;
  uses: number;
  created_at: string;
}

/** `preview_club_invite` result (null from the RPC means "no such invite"). */
export interface ClubInvitePreview {
  club: { name: string; slug: string };
  member_count: number;
  members: InvitePerson[];
  inviter: InvitePerson | null;
  expires_at: string | null;
  membership: 'active' | 'left' | 'removed' | 'banned' | null;
  requires_email: boolean;
}

/** `redeem_club_invite` result (null from the RPC means "no such invite"). */
export interface RedeemedClubInvite {
  club_id: string;
  slug: string;
  name: string;
  joined: boolean;
  already_member: boolean;
}

/** One row of `list_club_invites`. */
export interface ClubInviteListItem {
  id: string;
  created_at: string;
  expires_at: string | null;
  max_uses: number | null;
  uses: number;
  has_code: boolean;
  email: string | null;
  revoked_at: string | null;
  status: InviteStatus;
  invited_by: InvitePerson & { id: string };
}
