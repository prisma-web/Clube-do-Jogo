import { inviteShareMessage } from "@clube-do-jogo/domain/invites";

export type {
  ClubInviteListItem,
  ClubInvitePreview,
  CreatedClubInvite,
  RedeemedClubInvite,
} from "@clube-do-jogo/domain/invites";
export { expiryOptionLabel, inviteExpiryText, inviteUsesText } from "@clube-do-jogo/domain/invites";
export { createInvite, listInvites, previewInvite, redeemInvite, revokeInvite } from "@clube-do-jogo/data";

export function inviteUrl(path: string) {
  return `${window.location.origin}${path}`;
}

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

export async function shareInvite(invite: { url: string; clubName: string; code?: string | null }) {
  if (!canShare()) return "unsupported" as const;
  const message = inviteShareMessage(invite);
  try {
    await navigator.share({ ...message, url: invite.url });
    return "shared" as const;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancelled" as const;
    return "unsupported" as const;
  }
}
