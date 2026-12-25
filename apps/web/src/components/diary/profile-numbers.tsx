"use client";

import { formatAverageRating, profileLabels, profileNumbers, profileSubPath, profileTotals } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useRatingScale } from "@/hooks/use-rating-scale";
import { useProfileStats } from "./profile-diary-sections";
import { personal } from "./scope";

const row = "mx-auto mt-2 grid min-h-[3.25rem] w-60 grid-cols-2 min-[900px]:mt-4 min-[900px]:flex min-[900px]:w-auto min-[900px]:justify-center min-[900px]:gap-4";
const cell = "flex min-h-[3.25rem] flex-col items-center justify-center rounded-control text-center min-[900px]:px-3";
const pages = { followers: "seguidores", following: "seguindo" } as const;

function Count({ value, label }: { value: string; label: string }) {
  return (
    <>
      <span className="tabular text-title3 leading-6 text-label min-[900px]:text-title2">{value}</span>{" "}
      <span className="text-footnote text-label-2">{label}</span>
    </>
  );
}

export const ProfileNumbers = personal(function ProfileNumbers({ profileId, profileSlug, linked, totals }: { profileId: string; profileSlug?: string | null; linked: boolean; totals?: boolean }) {
  const stats = useProfileStats(profileId);
  const [scale] = useRatingScale();
  if (stats.isLoading) return <div aria-hidden className={row} />;
  if (!stats.data?.visible) return null;
  const average = stats.data.average_rating;
  return (
    <ul aria-label={profileLabels.numbers} className={row}>
      {profileNumbers(stats.data).map(({ key, value, label }) => {
        const content = <Count value={value} label={label} />;
        return (
          <li key={key}>
            {linked ? (
              <Link href={profileSubPath({ id: profileId, slug: profileSlug }, pages[key])} className={`${cell} hover:bg-fill-4 active:bg-fill-4`}>
                {content}
              </Link>
            ) : (
              <span className={cell}>{content}</span>
            )}
          </li>
        );
      })}
      {totals && profileTotals(stats.data, average === null ? null : formatAverageRating(average, scale)).map(({ key, value, label }) => (
        <li key={key} className={`${cell} max-[899px]:hidden`}>
          <Count value={value} label={label} />
        </li>
      ))}
    </ul>
  );
});
