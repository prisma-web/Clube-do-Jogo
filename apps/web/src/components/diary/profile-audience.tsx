"use client";

import { createContext, useContext } from "react";
import { audienceCode, parseAudience, PROFILE_AUDIENCES, type ProfileAudience } from "@clube-do-jogo/domain";
import { useDiary } from "./scope";
import { queryKeys } from "@clube-do-jogo/data";

const AudienceContext = createContext<ProfileAudience | null>(null);

export function ProfileAudienceProvider({ audience, children }: { audience: ProfileAudience | null; children: React.ReactNode }) {
  return <AudienceContext.Provider value={audience}>{children}</AudienceContext.Provider>;
}

export function useProfileAudience() {
  return useContext(AudienceContext);
}

const AS_FOLLOWER: ProfileAudience = { follower: true };

export function SharedView({ profileId, children }: { profileId: string; children: React.ReactNode }) {
  const audience = useProfileAudience();
  const { userId } = useDiary();
  return <ProfileAudienceProvider audience={audience ?? (profileId === userId ? AS_FOLLOWER : null)}>{children}</ProfileAudienceProvider>;
}

export const AUDIENCES = PROFILE_AUDIENCES;

export { parseAudience };

export function useAudienceKey() {
  const audience = useProfileAudience();
  return (rawKey: string) => (audience ? queryKeys.diary.preview(audience, rawKey) : rawKey);
}

export { audienceCode };
