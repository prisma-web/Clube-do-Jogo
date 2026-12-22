"use client";

import { useDesktop } from "@/hooks/use-desktop";
import { useGameView } from "@/hooks/use-game-view";

export function useCoverGrid() {
  const desktop = useDesktop();
  const [view] = useGameView();
  return desktop && view === "grid";
}
