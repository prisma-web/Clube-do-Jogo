"use client";

import { useDiary } from "@/components/diary/scope";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { diaryKeys, fetchGameNoteTimes, type NoteTime } from "@/lib/diary";

export function useNoteTimes(gameId: string) {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<NoteTime[]>(
    diaryKeys.noteTimes(gameId),
    () => (isDemo ? Promise.resolve([]) : fetchGameNoteTimes(supabase, userId!, gameId)),
    Boolean(userId),
  );
}
