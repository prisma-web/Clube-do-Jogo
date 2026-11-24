"use client";

import { createContext, useContext } from "react";
import { useStaleQuery } from "@/hooks/use-stale-query";
import {
  audienceCode,
  diaryKeys,
  fetchCanReadLibrary,
  fetchPlayingStatuses,
  fetchPreviewAccess,
  type PlayingEntry,
  type PreviewAccess,
  type ProfileAudience,
} from "@/lib/diary";
import { useDiary } from "./scope";

/**
 * "Ver como os outros veem" (docs/phase3-redesign.md › Perfil). Inside `ProfileAudienceProvider` the
 * profile's data hooks read your own profile as the chosen visitor would: the server applies the
 * same visibility rule as RLS to your own rows (`profile_preview_*`), so nothing private is fetched,
 * and each audience has its own cache entries, apart from your own data.
 */
const AudienceContext = createContext<ProfileAudience | null>(null);

export function ProfileAudienceProvider({ audience, children }: { audience: ProfileAudience | null; children: React.ReactNode }) {
  return <AudienceContext.Provider value={audience}>{children}</AudienceContext.Provider>;
}

/** The visitor being imagined, or null when the profile is read as the signed-in person. */
export function useProfileAudience() {
  return useContext(AudienceContext);
}

export const AUDIENCES: ReadonlyArray<{ audience: ProfileAudience; label: string; hint: string }> = [
  {
    audience: { follower: false, member: false },
    label: "Qualquer pessoa",
    hint: "Alguém fora dos seus clubes que não segue você: vê só o que é público.",
  },
  {
    audience: { follower: false, member: true },
    label: "Alguém dos seus clubes",
    hint: "Está num clube seu e não segue você: vê o que é público e, se você abriu, sua biblioteca.",
  },
  {
    audience: { follower: true, member: false },
    label: "Um seguidor",
    hint: "Segue você, fora dos seus clubes: vê o que é público e o que é para seguidores.",
  },
  {
    audience: { follower: true, member: true },
    label: "Um seguidor dos seus clubes",
    hint: "Segue você e está num clube seu: vê tudo que não é privado.",
  },
];

/** `?como=` of the preview; anything else is "Qualquer pessoa". */
export function parseAudience(value: string | null | undefined): ProfileAudience {
  return AUDIENCES.find((entry) => audienceCode(entry.audience) === value)?.audience ?? AUDIENCES[0].audience;
}

/** The full cache key of a profile query: your own data, or the preview's entry for the audience. */
export function useAudienceKey() {
  const audience = useProfileAudience();
  return (rawKey: string) => (audience ? diaryKeys.preview(audience, rawKey) : rawKey);
}

/** What the imagined visitor reaches (null outside a preview). */
export function usePreviewAccess() {
  const { supabase, isDemo } = useDiary();
  const audience = useProfileAudience();
  return useStaleQuery<PreviewAccess>(
    audience ? diaryKeys.preview(audience, "access") : "preview:none",
    () => (isDemo ? Promise.resolve({ profile: true, library: true }) : fetchPreviewAccess(supabase, audience!)),
    Boolean(audience),
  );
}

/**
 * Whether the reader sees the person's library (favorites, statuses, games, consoles): yourself
 * always; the imagined visitor as the server says; anyone else by `can_read_library`.
 */
export function useLibraryAccess(profileId: string | null) {
  const { supabase, userId, isDemo } = useDiary();
  const audience = useProfileAudience();
  const preview = usePreviewAccess();
  const mine = !audience && profileId === userId;
  const other = useStaleQuery<boolean>(
    diaryKeys.library(profileId || ""),
    () => (isDemo ? Promise.resolve(true) : fetchCanReadLibrary(supabase, profileId!)),
    Boolean(profileId) && !audience && !mine,
  );
  // A failed check counts as "not readable": the sections that wait for it still show.
  if (mine) return true;
  if (audience) return preview.status === "error" ? false : preview.data?.library;
  return other.status === "error" ? false : other.data;
}

/**
 * The games with status Jogando, or null when the reader may not see the statuses (the section
 * then falls back to what the visible logs say).
 */
export function usePlayingStatuses(profileId: string | null) {
  const { supabase, isDemo } = useDiary();
  const key = useAudienceKey();
  const library = useLibraryAccess(profileId);
  return useStaleQuery<PlayingEntry[] | null>(
    key(diaryKeys.playing(profileId || "")),
    () => (isDemo || !library ? Promise.resolve(null) : fetchPlayingStatuses(supabase, profileId!)),
    Boolean(profileId) && library !== undefined,
  );
}

export { audienceCode };
