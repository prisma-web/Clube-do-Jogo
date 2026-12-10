"use client";

import { queryKeys } from "@clube-do-jogo/data";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";
import type { CyclePeriod } from "./periods";

export function useCyclePeriods(gameId: string) {
  const { isDemo } = useApp();
  const { clubs } = useClub();
  const query = useStaleQuery<CyclePeriod[]>(
    queryKeys.notesCyclePeriods(gameId, clubs.map((club) => club.id)),
    async () => {
      const answers = await Promise.allSettled(
        clubs.map(async (club) => {
          const { data, error } = await createClient(club.id)
            .from("club_cycles")
            .select("month,status,started_at,ends_at,closed_at")
            .eq("game_id", gameId);
          if (error) throw error;
          return (data || []).map(
            (cycle): CyclePeriod => ({
              clubId: club.id,
              clubName: club.name,
              month: cycle.month,
              startedAt: cycle.started_at,
              endedAt: cycle.status === "active" ? null : cycle.closed_at || cycle.ends_at || cycle.started_at,
            }),
          );
        }),
      );
      return answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
    },
    !isDemo && clubs.length > 0,
    { staleTime: 5 * 60_000, persist: true },
  );
  return query.data || [];
}
