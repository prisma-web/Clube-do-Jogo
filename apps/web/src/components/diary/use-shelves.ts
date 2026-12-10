"use client";

import { useStaleQuery } from "@/hooks/use-stale-query";
import { demoShelves } from "@/lib/demo-registros";
import { fetchShelves, type ShelfEntry, queryKeys } from "@clube-do-jogo/data";
import { useDiary } from "./scope";

export function useShelves(enabled = true) {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<ShelfEntry[]>(
    queryKeys.diary.shelves(userId || ""),
    () => (isDemo ? Promise.resolve(demoShelves()) : fetchShelves(supabase, userId!)),
    Boolean(userId) && enabled,
  );
}
