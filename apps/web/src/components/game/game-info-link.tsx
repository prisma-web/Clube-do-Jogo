"use client";

import { Info } from "lucide-react";
import { openGameLabel, openGameShortLabel } from "@clube-do-jogo/domain";
import { IconLink } from "@/components/ui/button";
import { gameHref } from "@/lib/sections";

export function GameInfoLink({
  gameId,
  slug,
  title,
  variant,
  size,
  className,
}: {
  gameId: string;
  slug?: string | null;
  title: string;
  variant?: "plain" | "glass";
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <IconLink
      href={gameHref({ id: gameId, slug })}
      label={openGameLabel(title)}
      hint={openGameShortLabel}
      variant={variant}
      size={size}
      draggable={false}
      className={className}
    >
      <Info aria-hidden />
    </IconLink>
  );
}
