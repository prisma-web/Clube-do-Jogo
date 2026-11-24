"use client";

import { clubArt, type ClubArtSource } from "@/lib/club-art";
import { cn, initials } from "@/lib/utils";
import { ClubArtwork, useClubPicture } from "./club-art";

/**
 * The club's small tile (lists, the club switcher, the sidebar): its photo or, without one, its
 * placeholder art under the initials. A club known only by name (an invite preview) keeps the
 * monogram on the theme's accent.
 */
export function ClubMark({
  club,
  className = "size-9 text-footnote",
}: {
  club: { name: string } & Partial<ClubArtSource>;
  className?: string;
}) {
  const picture = useClubPicture(club.id ? (club as ClubArtSource) : null);
  if (!club.id)
    return (
      <span
        aria-hidden
        className={`theme-logo inline-grid shrink-0 place-items-center rounded-[30%] bg-[linear-gradient(135deg,var(--accent),var(--accent-2))] font-bold text-accent-fg ${className}`}
      >
        {initials(club.name)}
      </span>
    );
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-[30%] bg-fill-3 font-bold shadow-[inset_0_0_0_0.5px_var(--separator)]",
        className,
      )}
    >
      {picture ? (
        <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <>
          <ClubArtwork art={clubArt(club as ClubArtSource)} className="absolute inset-0" />
          {/* Text on the art: white on a dark veil in every theme (the art is a picture, not a surface). */}
          <span className="absolute inset-0 bg-black/30" />
          <span className="relative text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">{initials(club.name)}</span>
        </>
      )}
    </span>
  );
}
