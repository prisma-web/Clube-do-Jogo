"use client";

import { useStaleQuery } from "@/hooks/use-stale-query";
import { demoShelves } from "@/lib/demo-registros";
import { diaryKeys } from "@/lib/diary";
import { fetchShelves, type ShelfEntry } from "@clube-do-jogo/data";
import { useDiary } from "./scope";

export function useShelves(enabled = true) {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<ShelfEntry[]>(
    diaryKeys.shelves(userId || ""),
    () => (isDemo ? Promise.resolve(demoShelves()) : fetchShelves(supabase, userId!)),
    Boolean(userId) && enabled,
  );
}
