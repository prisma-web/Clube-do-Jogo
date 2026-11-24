"use client";

import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";
import type { CyclePeriod } from "./periods";

/**
 * The cycles, across all of the person's clubs, in which this game was the cycle game: only flavor
 * for the journal's period markers, so any failure (a club that does not answer) is skipped quietly.
 */
export function useCyclePeriods(gameId: string) {
  const { isDemo } = useApp();
  const { clubs } = useClub();
  const clubKey = clubs.map((club) => club.id).sort().join(",");
  const query = useStaleQuery<CyclePeriod[]>(
    `notes-cycle-periods:${gameId}:${clubKey}`,
    async () => {
      const answers = await Promise.allSettled(
        clubs.map(async (club) => {
          // club_cycles is club-scoped: each club is asked through its own client.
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
              // A closed cycle without an end on record marks nothing (an empty period).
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
