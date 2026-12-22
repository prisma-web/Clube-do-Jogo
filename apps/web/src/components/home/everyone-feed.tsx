"use client";

import { useExploreHome } from "@clube-do-jogo/client";
import { everyoneSections } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { AboutContent } from "@/components/about/about-content";
import { QueryState } from "@/components/ui/query-state";
import { FeedSections } from "./feed-sections";
import { GotyCard } from "./goty-card";
import { SectionsSkeleton } from "./sections";

export function EveryoneFeed() {
  const { user } = useAppPick("user");
  const home = useExploreHome();
  if (!user && home.error && home.data === undefined) return <AboutContent />;
  return (
    <div className="space-y-5">
      <GotyCard />
      <QueryState query={home} skeleton={<SectionsSkeleton />}>
        {(data) => <FeedSections sections={everyoneSections(data, Boolean(user))} viewerId={user?.id ?? null} />}
      </QueryState>
    </div>
  );
}
