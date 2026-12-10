"use client";

import { useDiary } from "@/components/diary/scope";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { diaryKeys } from "@/lib/diary";
import { fetchGameNoteTimes, type NoteTime } from "@clube-do-jogo/data";

export function useNoteTimes(gameId: string) {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<NoteTime[]>(
    diaryKeys.noteTimes(gameId),
    () => (isDemo ? Promise.resolve([]) : fetchGameNoteTimes(supabase, userId!, gameId)),
    Boolean(userId),
  );
}
