"use client";

import { everyoneSections } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { QueryState } from "@/components/ui/query-state";
import { FeedSections } from "./feed-sections";
import { GotyCard } from "./goty-card";
import { SectionsSkeleton } from "./sections";
import { useExploreHome } from "./use-explore";

export function EveryoneFeed() {
  const { user } = useApp();
  const home = useExploreHome();
  return (
    <div className="space-y-5">
      <GotyCard />
      <QueryState query={home} skeleton={<SectionsSkeleton />}>
        {(data) => <FeedSections sections={everyoneSections(data, Boolean(user))} viewerId={user?.id ?? null} />}
      </QueryState>
    </div>
  );
}
