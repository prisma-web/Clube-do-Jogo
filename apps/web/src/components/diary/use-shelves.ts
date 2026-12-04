"use client";

import { useStaleQuery } from "@/hooks/use-stale-query";
import { demoShelves } from "@/lib/demo-registros";
import { diaryKeys, fetchShelves, type ShelfEntry } from "@/lib/diary";
import { useDiary } from "./scope";

export function useShelves(enabled = true) {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<ShelfEntry[]>(
    diaryKeys.shelves(userId || ""),
    () => (isDemo ? Promise.resolve(demoShelves()) : fetchShelves(supabase, userId!)),
    Boolean(userId) && enabled,
  );
}
