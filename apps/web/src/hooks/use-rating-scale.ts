"use client";

import { useEffect } from "react";
import { fetchRatingScale } from "@clube-do-jogo/data";
import { DEFAULT_RATING_SCALE, type RatingScale } from "@clube-do-jogo/domain";
import { createDataPort } from "@/lib/supabase/client";
import { usePersistentState } from "./use-persistent-state";

export function useRatingScale() {
  return usePersistentState<RatingScale>("preferences:rating-scale-choice", DEFAULT_RATING_SCALE);
}

export function useAccountRatingScale(userId: string | null) {
  const [, setScale] = useRatingScale();
  useEffect(() => {
    if (!userId) return;
    let current = true;
    fetchRatingScale(createDataPort().database, userId).then(
      (scale) => {
        if (current) setScale(scale);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [setScale, userId]);
}
