"use client";

import { LayoutGrid, List } from "lucide-react";
import { searchKindLabels } from "@clube-do-jogo/domain";
import { SEARCH_KINDS } from "@clube-do-jogo/domain/catalog-taxonomy";
import { IconButton } from "@/components/ui/button";
import { useGameView } from "@/hooks/use-game-view";

export const KIND_OPTIONS = SEARCH_KINDS.map((value) => ({ value, label: searchKindLabels[value].label }));

export function ViewToggle() {
  const [view, setView] = useGameView();
  const grid = view === "grid";
  return (
    <IconButton label={grid ? "Ver em lista" : "Ver em grade"} onClick={() => setView(grid ? "list" : "grid")}>
      {grid ? <List /> : <LayoutGrid />}
    </IconButton>
  );
}
