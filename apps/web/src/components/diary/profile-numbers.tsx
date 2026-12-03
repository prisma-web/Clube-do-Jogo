"use client";

import { profileNumbers, type ProfileNumber } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { Skeleton } from "@/components/ui/skeleton";
import { useProfileAudience } from "./profile-audience";
import { profileSubPath, useProfileStats } from "./profile-diary-sections";

const row = "mx-auto mt-3 grid auto-cols-[minmax(0,7.5rem)] grid-flow-col justify-center";
const cell = "flex min-h-[3.25rem] min-w-0 flex-col items-center justify-center rounded-[min(var(--r-control),0.875rem)] px-1 text-center";

export function ProfileNumbers({ profileId, mine }: { profileId: string; mine: boolean }) {
  const audience = useProfileAudience();
  const stats = useProfileStats(profileId);
  const numbers = stats.data?.visible ? profileNumbers(stats.data) : [];
  const hrefs: Record<ProfileNumber, string> = {
    logs: mine ? "/diario" : profileSubPath(profileId, "diario"),
    followers: profileSubPath(profileId, "seguidores"),
    following: profileSubPath(profileId, "seguindo"),
  };

  if (stats.isInitialLoading)
    return (
      <div aria-hidden className={row}>
        {[0, 1, 2].map((index) => (
          <span key={index} className={`${cell} w-[7.5rem] max-w-full gap-1.5`}>
            <Skeleton className="h-5 w-8" />
            <Skeleton className="h-3 w-16 max-w-full" />
          </span>
        ))}
      </div>
    );
  if (!numbers.length) return null;
  return (
    <ul aria-label="Números do perfil" className={row}>
      {numbers.map(({ key, value, label }) => {
        const content = (
          <>
            <span className="tabular text-title3 leading-6 text-label">{value}</span>{" "}
            <span className="max-w-full truncate text-footnote text-label-2">{label}</span>
          </>
        );
        return (
          <li key={key} className="min-w-0">
            {audience ? (
              <span className={cell}>{content}</span>
            ) : (
              <Link href={hrefs[key]} className={`${cell} hover:bg-fill-4 active:bg-fill-4`}>
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
