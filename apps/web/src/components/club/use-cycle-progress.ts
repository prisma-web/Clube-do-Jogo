"use client";

import { useCallback, useState } from "react";
import { projectedProgress, withProjectedProgress, type GameStatus } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { useClassProgress, type ClassProgressRow } from "@/components/progress-list";

export function useCycleProgress(gameId: string | undefined) {
  const { user } = useAppPick("user");
  const [diary, setDiary] = useState<{ gameId: string; status: GameStatus | null } | null>(null);
  const progress = useClassProgress(gameId);
  const mine = diary && diary.gameId === gameId ? projectedProgress(diary.status) : null;
  const rows: ClassProgressRow[] | undefined = progress.data && withProjectedProgress(progress.data, user?.id, mine);
  const onStatus = useCallback((status: GameStatus | null) => gameId && setDiary({ gameId, status }), [gameId]);
  return { rows, onStatus };
}
