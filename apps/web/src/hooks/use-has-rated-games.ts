"use client";

import { useApp } from "@/components/app-provider";
import type { DiscoverItem } from "@/lib/types";
import { readJsonResponse } from "@/lib/user-errors";
import { useStaleQuery } from "./use-stale-query";
import { queryKeys } from "@clube-do-jogo/data";

export function useHasRatedGames(enabled: boolean) {
  const { isDemo } = useApp();
  const { data } = useStaleQuery(
    queryKeys.discoverHasRated,
    async () => {
      if (isDemo) return true;
      const page = await readJsonResponse<{ items: DiscoverItem[] }>(
        fetch("/api/discover?source=rated&limit=3"),
        "Não foi possível carregar os jogos.",
      );
      return page.items.some(({ game }) => game.average_rating != null);
    },
    enabled,
    { staleTime: 3_600_000 },
  );
  return data;
}
