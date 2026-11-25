import type { DataSupabaseClient } from "@clube-do-jogo/data";
import {
  INVITE_EXPIRY_OPTIONS,
  type ClubInviteListItem,
  type ClubInvitePreview,
  type CreatedClubInvite,
  type RedeemedClubInvite,
} from "@clube-do-jogo/domain/invites";
import { INVITE_NOT_FOUND_TEXT } from "@clube-do-jogo/domain/stable-errors";
import { ClubRpcError, callRpc } from "./club-rpc";
import { formatRemaining } from "./when";

export type { ClubInviteListItem, ClubInvitePreview, CreatedClubInvite, RedeemedClubInvite };

/** Cache key of the active invites of the current club. */
export const INVITES_KEY = "club-invites";

export function listInvites(supabase: DataSupabaseClient, clubId: string) {
  return callRpc<ClubInviteListItem[] | null>(
    supabase,
    "list_club_invites",
    { target_club: clubId, include_inactive: false },
    "Não foi possível carregar os convites.",
  ).then((items) => items || []);
}

export function createInvite(
  supabase: DataSupabaseClient,
  clubId: string,
  options: { expiresIn: number | null; maxUses: number | null; withCode: boolean },
) {
  return callRpc<CreatedClubInvite>(
    supabase,
    "create_club_invite",
    {
      target_club: clubId,
      expires_in: options.expiresIn,
      max_uses: options.maxUses,
      with_code: options.withCode,
    },
    "Não foi possível criar o convite. Tente novamente.",
  );
}

export function revokeInvite(supabase: DataSupabaseClient, inviteId: string) {
  return callRpc<null>(
    supabase,
    "revoke_club_invite",
    { target_invite: inviteId },
    "Não foi possível revogar o convite. Tente novamente.",
  );
}

/** Null when the link or code does not exist. */
export function previewInvite(supabase: DataSupabaseClient, tokenOrCode: string) {
  return callRpc<ClubInvitePreview | null>(
    supabase,
    "preview_club_invite",
    { token_or_code: tokenOrCode },
    "Não foi possível abrir o convite. Tente novamente.",
  );
}

/** Joins the club of an invite. Throws with a clear text when the invite does not exist. */
export async function redeemInvite(supabase: DataSupabaseClient, tokenOrCode: string) {
  const joined = await callRpc<RedeemedClubInvite | null>(
    supabase,
    "redeem_club_invite",
    { token_or_code: tokenOrCode },
    "Não foi possível entrar no clube. Tente novamente.",
  );
  if (!joined) throw new ClubRpcError(INVITE_NOT_FOUND_TEXT, "invite_not_found");
  return joined;
}

export function inviteUrl(path: string) {
  return `${window.location.origin}${path}`;
}

/** "Expira em 3 dias" · "Não expira" · "Expirado". */
export function inviteExpiryText(expiresAt: string | null, now = new Date()) {
  if (!expiresAt) return "Não expira";
  const left = formatRemaining(expiresAt, now);
  return left ? `Expira em ${left}` : "Expirado";
}

/** "3 de 10 usos" · "12 usos" (unlimited) · "Nenhum uso". */
export function inviteUsesText(uses: number, maxUses: number | null) {
  if (maxUses !== null) return `${uses} de ${maxUses} ${maxUses === 1 ? "uso" : "usos"}`;
  if (!uses) return "Nenhum uso · ilimitado";
  return `${uses} ${uses === 1 ? "uso" : "usos"} · ilimitado`;
}

export function expiryOptionLabel(seconds: number | null) {
  return INVITE_EXPIRY_OPTIONS.find((option) => option.seconds === seconds)?.label || "";
}

/** Copies text; false when the browser refused (no permission, insecure context). */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const field = document.createElement("textarea");
      field.value = text;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      return copied;
    } catch {
      return false;
    }
  }
}

export function canShare() {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

/**
 * Opens the system share sheet. "shared" when it was sent, "cancelled" when the person closed the
 * sheet, "unsupported" when the browser has no Web Share API (the caller then copies the link).
 */
export async function shareInvite(invite: { url: string; clubName: string; code?: string | null }) {
  if (!canShare()) return "unsupported" as const;
  const text = invite.code
    ? `Entre no ${invite.clubName} no Clube do Jogo. Código: ${invite.code}`
    : `Entre no ${invite.clubName} no Clube do Jogo.`;
  try {
    await navigator.share({ title: `Convite para ${invite.clubName}`, text, url: invite.url });
    return "shared" as const;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancelled" as const;
    return "unsupported" as const;
  }
}
