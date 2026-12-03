"use client";

import { useMemo } from "react";
import { ExploreDataClient } from "@clube-do-jogo/data";
import type { ExploreFriends, ExploreHome, StaffPost } from "@clube-do-jogo/domain";
import { useDiary } from "@/components/diary/scope";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { apiFetch } from "@/lib/api-client";

function useExploreClient() {
  const { supabase } = useDiary();
  return useMemo(() => new ExploreDataClient(supabase, { request: apiFetch }), [supabase]);
}

export function useExploreHome() {
  const explore = useExploreClient();
  return useStaleQuery<ExploreHome>("explore-home", () => explore.readHome(), true, { persist: true, staleTime: 120_000 });
}

export function useExploreFriends() {
  const explore = useExploreClient();
  const { userId } = useDiary();
  return useStaleQuery<ExploreFriends>("explore-friends", () => explore.readFriends(), Boolean(userId), { persist: true, staleTime: 60_000 });
}

export function useStaffPost(id: string) {
  const explore = useExploreClient();
  return useStaleQuery<StaffPost | null>(`staff-post:${id}`, () => explore.readStaffPost(id), true, {
    staleTime: 300_000,
    isEmpty: (post) => !post,
  });
}
