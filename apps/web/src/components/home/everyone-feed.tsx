"use client";

import { useExploreHome } from "@clube-do-jogo/client";
import { everyoneSections, type ExploreHome } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { LandingPitch } from "@/components/landing/landing-pitch";
import { QueryState } from "@/components/ui/query-state";
import { cn } from "@/lib/utils";
import { FeedSections } from "./feed-sections";
import { GotyCard } from "./goty-card";
import { SectionsSkeleton } from "./sections";

export function EveryoneFeed({ seed }: { seed: ExploreHome | null }) {
  const { user } = useAppPick("user");
  const { data: live, error, refetch, isPending } = useExploreHome();
  const data = live ?? (user && error ? undefined : (seed ?? undefined));
  const onlySeed = isPending && data !== undefined;
  if (!user && error && data === undefined) return <LandingPitch />;
  return (
    <div className={cn("space-y-5", onlySeed && "min-h-svh")}>
      <GotyCard />
      <QueryState query={{ data, error, refetch }} skeleton={<SectionsSkeleton />}>
        {(home) => <FeedSections sections={everyoneSections(home, Boolean(user))} viewerId={user?.id ?? null} />}
      </QueryState>
    </div>
  );
}
