"use client";

import { useExploreHome } from "@clube-do-jogo/client";
import { everyoneSections } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { LandingPitch } from "@/components/landing/landing-pitch";
import { QueryState } from "@/components/ui/query-state";
import { FeedSections } from "./feed-sections";
import { GotyCard } from "./goty-card";
import { SectionsSkeleton } from "./sections";

export function EveryoneFeed() {
  const { user } = useAppPick("user");
  const home = useExploreHome();
  if (!user && home.error && home.data === undefined) return <LandingPitch />;
  return (
    <div className="space-y-5">
      <GotyCard />
      <QueryState query={home} skeleton={<SectionsSkeleton />}>
        {(data) => <FeedSections sections={everyoneSections(data, Boolean(user))} viewerId={user?.id ?? null} />}
      </QueryState>
    </div>
  );
}
