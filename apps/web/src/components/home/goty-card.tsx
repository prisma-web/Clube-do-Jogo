"use client";

import { useGotyEdition } from "@clube-do-jogo/client";
import { GOTY_2026_DEFAULT_EVENT, GOTY_PATH, gotyCopy } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useAppPick } from "@/components/app-provider";
import { GotyClubCard } from "@/components/goty/goty-club-card";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function GotyCardSkeleton() {
  return (
    <div className="card p-4" aria-hidden>
      <Skeleton className="h-[1.375rem] w-1/3" />
      <div className="mt-3 grid grid-cols-6 gap-1.5">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="aspect-[3/4] rounded-[6px]" />
        ))}
      </div>
      <Skeleton className="mt-3 h-11 w-1/2" />
    </div>
  );
}

export function GotyCard() {
  const { user } = useAppPick("user");
  const edition = useGotyEdition();
  if (user)
    return (
      <div className="max-w-xl">{edition.data || edition.error ? <GotyClubCard /> : <GotyCardSkeleton />}</div>
    );
  return (
    <Link href={GOTY_PATH} className="boot-visitor card flex max-w-xl items-center gap-4 p-4 transition-colors hover:bg-fill-4">
      <span className="min-w-0 flex-1">
        <span className="block text-headline text-label">{GOTY_2026_DEFAULT_EVENT.title}</span>
        <span className="block text-subhead text-label-2">{gotyCopy.cardInvite}</span>
      </span>
      <span className={buttonClass({ size: "sm", className: "shrink-0 px-5" })}>{gotyCopy.cardGuess}</span>
    </Link>
  );
}
