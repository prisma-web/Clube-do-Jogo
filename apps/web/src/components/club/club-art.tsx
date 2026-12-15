"use client";

import { useEffect, useId, useSyncExternalStore } from "react";
import { avatarImageStyle, CLUB_ART_VIEWBOX, clubArtMarkup } from "@clube-do-jogo/domain";
import { readClubPicture, type ClubPicture } from "@clube-do-jogo/data";
import { createDataPort } from "@/lib/supabase/client";
import { clubArt, type ClubArtSource } from "@/lib/club-art";
import { cn } from "@/lib/utils";

export { CLUB_ARTS } from "@clube-do-jogo/domain";

export function ClubArtwork({ art, className }: { art: number; className?: string }) {
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg
      aria-hidden
      viewBox={CLUB_ART_VIEWBOX}
      preserveAspectRatio="xMidYMid slice"
      className={cn("block size-full", className)}
      dangerouslySetInnerHTML={{ __html: clubArtMarkup(art, prefix) }}
    />
  );
}

export type ClubPhoto = ClubPicture;
type PictureEntry = { status: "loading" | "ready" | "missing"; photo: ClubPhoto | null };
const pictures = new Map<string, PictureEntry>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const pictureKey = (clubId: string, version: string) => `${clubId}:${version}`;

function loadPicture(clubId: string, version: string) {
  const key = pictureKey(clubId, version);
  if (pictures.has(key)) return;
  pictures.set(key, { status: "loading", photo: null });
  void readClubPicture(createDataPort().database, clubId).then(
    (photo) => {
      pictures.set(key, { status: photo ? "ready" : "missing", photo });
      emit();
    },
    () => {
      pictures.set(key, { status: "missing", photo: null });
      emit();
    },
  );
}

export function primeClubPicture(clubId: string, version: string, photo: ClubPhoto) {
  pictures.set(pictureKey(clubId, version), { status: "ready", photo });
  emit();
}

export function useClubPicture(club: ClubArtSource | null | undefined) {
  const version = club?.pictureVersion || null;
  const key = club && version ? pictureKey(club.id, version) : null;
  const entry = useSyncExternalStore(
    subscribe,
    () => (key ? pictures.get(key) : undefined),
    () => undefined,
  );
  const clubId = club?.id;
  useEffect(() => {
    if (clubId && version) loadPicture(clubId, version);
  }, [clubId, version]);
  return entry?.status === "ready" ? entry.photo : null;
}

export function ClubCover({
  club,
  art,
  picture,
  className,
}: {
  club: ClubArtSource;
  art?: number;
  picture?: ClubPhoto | null;
  className?: string;
}) {
  const own = useClubPicture(picture === undefined ? club : null);
  const photo = picture === undefined ? own : picture;
  return (
    <span aria-hidden className={cn("relative block overflow-hidden bg-fill-3", className)}>
      <ClubArtwork art={art ?? clubArt(club)} className="absolute inset-0" />
      {photo && <img src={photo.url} alt="" style={avatarImageStyle(photo.crop)} className="absolute inset-0 size-full object-cover" />}
    </span>
  );
}
