export const INVITE_CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const INVITE_CODE_LENGTH = 8;

const CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function normalizeInviteCode(raw: string): string | null {
  const code = raw.replace(/[\s-]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
  return CODE_PATTERN.test(code) ? code : null;
}

export function formatInviteCode(code: string): string {
  const normalized = normalizeInviteCode(code);
  return normalized ? `${normalized.slice(0, 4)}-${normalized.slice(4)}` : code;
}

export function maskInviteCodeInput(raw: string): string {
  const typed = raw.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-HJKMNP-TV-Z]/g, '').slice(0, INVITE_CODE_LENGTH);
  return typed.length > 4 ? `${typed.slice(0, 4)}-${typed.slice(4)}` : typed;
}

export function isInviteToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}

export type InviteInput = { kind: 'token' | 'code'; value: string };

export function parseInviteInput(raw: string): InviteInput | null {
  const text = raw.trim();
  const fromLink = /\/convite\/([A-Za-z0-9_-]{43})(?:[/?#]|$)/.exec(text)?.[1];
  if (fromLink) return { kind: 'token', value: fromLink };
  if (isInviteToken(text)) return { kind: 'token', value: text };
  const code = normalizeInviteCode(text);
  return code ? { kind: 'code', value: code } : null;
}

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

export interface ClubInvitePreview {
  club: { name: string; slug: string };
  member_count: number;
  members: InvitePerson[];
  inviter: InvitePerson | null;
  expires_at: string | null;
  membership: 'active' | 'left' | 'removed' | 'banned' | null;
  requires_email: boolean;
}

export interface RedeemedClubInvite {
  club_id: string;
  slug: string;
  name: string;
  joined: boolean;
  already_member: boolean;
}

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
