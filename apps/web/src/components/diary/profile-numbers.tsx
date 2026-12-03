"use client";

import { profileNumbers } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useProfileAudience } from "./profile-audience";
import { profileSubPath, useProfileStats } from "./profile-diary-sections";
import { personal } from "./scope";

const item = "inline-flex min-h-11 items-center gap-1 rounded-button px-3 text-subhead text-label-2";
const pages = { followers: "seguidores", following: "seguindo" } as const;

export const ProfileNumbers = personal(function ProfileNumbers({ profileId }: { profileId: string }) {
  const audience = useProfileAudience();
  const stats = useProfileStats(profileId);
  const numbers = stats.data?.visible ? profileNumbers(stats.data) : [];
  if (stats.isInitialLoading) return <div aria-hidden className="h-11" />;
  if (!numbers.some(({ key }) => key !== "logs")) return null;
  return (
    <ul aria-label="Seguidores" className="flex justify-center">
      {numbers.map(({ key, value, label }) => {
        if (key === "logs") return null;
        const content = (
          <>
            <span className="tabular font-semibold text-label">{value}</span> {label}
          </>
        );
        return (
          <li key={key}>
            {audience ? (
              <span className={item}>{content}</span>
            ) : (
              <Link href={profileSubPath(profileId, pages[key])} className={`${item} hover:bg-fill-4 active:bg-fill-4`}>
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
});
