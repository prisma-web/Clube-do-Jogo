"use client";

import { profileNumbers } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useProfileAudience } from "./profile-audience";
import { profileSubPath, useProfileStats } from "./profile-diary-sections";
import { personal } from "./scope";

const row = "mx-auto mt-2 grid min-h-[3.25rem] w-60 grid-cols-2";
const cell = "flex min-h-[3.25rem] flex-col items-center justify-center rounded-control text-center";
const pages = { followers: "seguidores", following: "seguindo" } as const;

export const ProfileNumbers = personal(function ProfileNumbers({ profileId }: { profileId: string }) {
  const audience = useProfileAudience();
  const stats = useProfileStats(profileId);
  if (stats.isInitialLoading) return <div aria-hidden className={row} />;
  if (!stats.data?.visible) return null;
  return (
    <ul aria-label="Seguidores" className={row}>
      {profileNumbers(stats.data).map(({ key, value, label }) => {
        const content = (
          <>
            <span className="tabular text-title3 leading-6 text-label">{value}</span>{" "}
            <span className="text-footnote text-label-2">{label}</span>
          </>
        );
        return (
          <li key={key}>
            {audience ? (
              <span className={cell}>{content}</span>
            ) : (
              <Link href={profileSubPath(profileId, pages[key])} className={`${cell} hover:bg-fill-4 active:bg-fill-4`}>
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
});
