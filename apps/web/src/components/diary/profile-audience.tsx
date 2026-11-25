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

const AudienceContext = createContext<ProfileAudience | null>(null);

export function ProfileAudienceProvider({ audience, children }: { audience: ProfileAudience | null; children: React.ReactNode }) {
  return <AudienceContext.Provider value={audience}>{children}</AudienceContext.Provider>;
}

export function useProfileAudience() {
  return useContext(AudienceContext);
}

export const AUDIENCES: ReadonlyArray<{ audience: ProfileAudience; label: string; hint: string }> = [
  {
    audience: { follower: false },
    label: "Qualquer pessoa",
    hint: "Quem não segue você, com conta ou sem: vê o que é público.",
  },
  {
    audience: { follower: true },
    label: "Um seguidor",
    hint: "Quem segue você: vê o que é público e o que é para seguidores.",
  },
];

export function parseAudience(value: string | null | undefined): ProfileAudience {
  return AUDIENCES.find((entry) => audienceCode(entry.audience) === value)?.audience ?? AUDIENCES[0].audience;
}

export function useAudienceKey() {
  const audience = useProfileAudience();
  return (rawKey: string) => (audience ? diaryKeys.preview(audience, rawKey) : rawKey);
}

export function usePreviewAccess() {
  const { supabase, isDemo } = useDiary();
  const audience = useProfileAudience();
  return useStaleQuery<PreviewAccess>(
    audience ? diaryKeys.preview(audience, "access") : "preview:none",
    () => (isDemo ? Promise.resolve({ profile: true, library: true }) : fetchPreviewAccess(supabase, audience!)),
    Boolean(audience),
  );
}

export function useLibraryAccess(profileId: string | null) {
  const { supabase, userId, isDemo } = useDiary();
  const audience = useProfileAudience();
  const preview = usePreviewAccess();
  const mine = !audience && profileId === userId;
  const other = useStaleQuery<boolean>(
    diaryKeys.library(profileId || ""),
    () => (isDemo ? Promise.resolve(true) : fetchCanReadLibrary(supabase, profileId!)),
    Boolean(profileId) && Boolean(userId) && !audience && !mine,
  );
  if (mine) return true;
  if (!userId) return false;
  if (audience) return preview.status === "error" ? false : preview.data?.library;
  return other.status === "error" ? false : other.data;
}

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
