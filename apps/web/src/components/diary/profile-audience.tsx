"use client";

import { createContext, useContext } from "react";
import { audienceCode, type ProfileAudience } from "@clube-do-jogo/domain";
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
  return (rawKey: string) => (audience ? queryKeys.diary.preview(audience, rawKey) : rawKey);
}

export { audienceCode };
