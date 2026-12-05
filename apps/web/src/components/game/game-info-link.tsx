"use client";

import { Info } from "lucide-react";
import { openGameLabel, openGameShortLabel } from "@clube-do-jogo/domain";
import { IconLink } from "@/components/ui/button";
import { gameHref } from "@/lib/sections";

export function GameInfoLink({ gameId, title, className }: { gameId: string; title: string; className?: string }) {
  return (
    <IconLink href={gameHref(gameId)} label={openGameLabel(title)} hint={openGameShortLabel} draggable={false} className={className}>
      <Info aria-hidden />
    </IconLink>
  );
}
