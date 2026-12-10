import { INVITE_NOT_FOUND_TEXT, type ClubInviteListItem, type ClubInvitePreview, type CreatedClubInvite, type RedeemedClubInvite } from '@clube-do-jogo/domain';
import { ClubRpcError, callRpc } from './club-rpc';
import type { DataSupabaseClient } from './supabase';

export interface InviteOptions {
  expiresIn: number | null;
  maxUses: number | null;
  withCode: boolean;
}

export function listInvites(supabase: DataSupabaseClient, clubId: string): Promise<ClubInviteListItem[]> {
  return callRpc<ClubInviteListItem[] | null>(
    supabase,
    'list_club_invites',
    { target_club: clubId, include_inactive: false },
    'Não foi possível carregar os convites.',
  ).then(items => items || []);
}

export function createInvite(supabase: DataSupabaseClient, clubId: string, options: InviteOptions): Promise<CreatedClubInvite> {
  return callRpc<CreatedClubInvite>(
    supabase,
    'create_club_invite',
    { target_club: clubId, expires_in: options.expiresIn, max_uses: options.maxUses, with_code: options.withCode },
    'Não foi possível criar o convite. Tente novamente.',
  );
}

export function revokeInvite(supabase: DataSupabaseClient, inviteId: string): Promise<null> {
  return callRpc<null>(supabase, 'revoke_club_invite', { target_invite: inviteId }, 'Não foi possível revogar o convite. Tente novamente.');
}

export function previewInvite(supabase: DataSupabaseClient, tokenOrCode: string): Promise<ClubInvitePreview | null> {
  return callRpc<ClubInvitePreview | null>(supabase, 'preview_club_invite', { token_or_code: tokenOrCode }, 'Não foi possível abrir o convite. Tente novamente.');
}

export async function redeemInvite(supabase: DataSupabaseClient, tokenOrCode: string): Promise<RedeemedClubInvite> {
  const joined = await callRpc<RedeemedClubInvite | null>(
    supabase,
    'redeem_club_invite',
    { token_or_code: tokenOrCode },
    'Não foi possível entrar no clube. Tente novamente.',
  );
  if (!joined) throw new ClubRpcError(INVITE_NOT_FOUND_TEXT, 'invite_not_found');
  return joined;
}

export function inviteUrl(origin: string, invite: Pick<CreatedClubInvite, 'path' | 'token'>): string {
  return `${origin.replace(/\/+$/, '')}${invite.path || `/convite/${invite.token}`}`;
}
