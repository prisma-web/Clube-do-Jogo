"use client";

import { useStaleQuery } from "@/hooks/use-stale-query";
import { diaryKeys } from "@/lib/diary";
import { fetchIsFavorite } from "@clube-do-jogo/data";
import { useDiary } from "./scope";

const demoFavorites = new Set<string>();

export function keepDemoFavorite(gameId: string, favorite: boolean) {
  if (favorite) demoFavorites.add(gameId);
  else demoFavorites.delete(gameId);
}

export function useFavorite(gameId: string) {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<boolean>(
    diaryKeys.favorite(gameId),
    () => (isDemo ? Promise.resolve(demoFavorites.has(gameId)) : fetchIsFavorite(supabase, userId!, gameId)),
    Boolean(userId),
  );
}
