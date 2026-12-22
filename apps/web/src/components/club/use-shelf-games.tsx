"use client";

import { useMemo } from "react";
import { buildClubShelf, clubTabHref } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import type { GameEntry } from "@/components/game/game-card";

export function useShelfGames() {
  const { cycles } = useAppPick("cycles");
  const { club } = useClub();
  return useMemo(() => {
    const closed = buildClubShelf(cycles).filter((box) => box.closed && box.game).reverse();
    const games = closed.map<GameEntry>((box) => ({
      game: { ...box.game!, image_url: box.game!.image_url ?? null },
      listKey: box.month,
      href: `${clubTabHref(club!.slug, "estante")}&mes=${box.month}`,
      coverOpensGame: true,
      hideYear: true,
      meta: <span className="truncate">{box.label}</span>,
    }));
    return { closed, games };
  }, [club, cycles]);
}
