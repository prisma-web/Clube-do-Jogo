"use client";

import { GameCollectionSkeleton } from "@/components/game/game-card";
import { CoverGridSkeleton } from "@/components/home/desktop/cover-grid-skeleton";
import { useCoverGrid } from "./use-cover-grid";

export function GamesSkeleton({ count }: { count: number }) {
  return useCoverGrid() ? <CoverGridSkeleton count={count} /> : <GameCollectionSkeleton count={count} />;
}
