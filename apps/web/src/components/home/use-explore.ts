"use client";

import type { ExploreFriends, ExploreHome, StaffPost } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { queryKeys } from "@clube-do-jogo/data";

export function useExploreHome() {
  const { dataClient } = useApp();
  return useStaleQuery<ExploreHome>(queryKeys.exploreHome, () => dataClient.explore.readHome(), true, { persist: true, staleTime: 120_000 });
}

export function useExploreFriends() {
  const { dataClient, user } = useApp();
  return useStaleQuery<ExploreFriends>(queryKeys.exploreFriends, () => dataClient.explore.readFriends(), Boolean(user), { persist: true, staleTime: 60_000 });
}

export function useStaffPost(id: string) {
  const { dataClient } = useApp();
  return useStaleQuery<StaffPost | null>(queryKeys.staffPost(id), () => dataClient.explore.readStaffPost(id), true, {
    staleTime: 300_000,
    isEmpty: (post) => !post,
  });
}
