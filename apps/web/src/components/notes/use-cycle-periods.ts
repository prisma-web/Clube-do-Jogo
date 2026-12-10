"use client";

import { fetchCyclePeriods, queryKeys } from "@clube-do-jogo/data";
import type { NoteCyclePeriod } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";

export function useCyclePeriods(gameId: string) {
  const { isDemo } = useApp();
  const { clubs } = useClub();
  const query = useStaleQuery<NoteCyclePeriod[]>(
    queryKeys.notesCyclePeriods(gameId, clubs.map((club) => club.id)),
    () => fetchCyclePeriods(clubs, (clubId) => createClient(clubId), gameId),
    !isDemo && clubs.length > 0,
    { staleTime: 5 * 60_000, persist: true },
  );
  return query.data || [];
}
