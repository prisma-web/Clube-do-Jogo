"use client";

import { ClubMark } from "./club-mark";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import type { ClubInvitePreview } from "@/lib/invites";
import { inviteExpiryText } from "@/lib/invites";

/** What an invite leads to: the club, how many people are in it, a few faces and who invited. */
export function InvitePreview({ preview }: { preview: ClubInvitePreview }) {
  // The preview carries no ids (it is public): the position is a stable key within this list.
  const people = preview.members.map((member, index) => ({ ...member, id: String(index) }));
  return (
    <div className="flex flex-col items-center text-center">
      <ClubMark club={preview.club} className="size-20 text-title2" />
      <p className="mt-4 text-subhead text-label-2">Você recebeu um convite para</p>
      <h2 className="font-display mt-0.5 text-title1 text-label [overflow-wrap:anywhere]">{preview.club.name}</h2>
      <div className="mt-3 flex min-h-8 items-center justify-center gap-2.5">
        {people.length > 0 && <AvatarStack people={people} max={5} size="size-8" />}
        <span className="tabular text-subhead text-label-2">
          {preview.member_count} {preview.member_count === 1 ? "membro" : "membros"}
        </span>
      </div>
      {preview.inviter && (
        <p className="mt-4 flex max-w-full items-center justify-center gap-2 text-subhead text-label-2">
          <Avatar
            src={preview.inviter.avatar_url}
            crop={preview.inviter.avatar_crop}
            name={preview.inviter.name}
            className="size-6 text-[9px]"
          />
          <span className="min-w-0 truncate">
            Convite de <span className="font-medium text-label">{preview.inviter.name}</span>
          </span>
        </p>
      )}
      <p className="mt-1 text-footnote text-label-2">{inviteExpiryText(preview.expires_at)}</p>
    </div>
  );
}

/** Why this person cannot use the invite, when the preview already says so. */
export function inviteBlockText(preview: ClubInvitePreview) {
  if (preview.membership === "banned") return "Sua participação neste clube foi bloqueada por um administrador.";
  if (preview.requires_email) return "Este convite vale só para o e-mail convidado. Entre com essa conta.";
  return null;
}
