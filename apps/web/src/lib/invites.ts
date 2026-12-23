import { inviteShareMessage } from "@clube-do-jogo/domain/invites";

export type {
  ClubInviteListItem,
  ClubInvitePreview,
  CreatedClubInvite,
  RedeemedClubInvite,
} from "@clube-do-jogo/domain/invites";
export { expiryOptionLabel, inviteExpiryText, inviteUsesText } from "@clube-do-jogo/domain/invites";
export { copyText } from "./copy-text";
export { createInvite, listInvites, previewInvite, redeemInvite, revokeInvite } from "@clube-do-jogo/data";

export function inviteUrl(path: string) {
  return `${window.location.origin}${path}`;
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
