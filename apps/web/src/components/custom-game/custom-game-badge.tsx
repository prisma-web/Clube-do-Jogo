"use client";

import { Lock } from "lucide-react";
import { useClub } from "@/components/club-provider";
import type { Game } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * "Personalizado · <Clube>": marks a club custom game (only that club's members see it). Without the
 * club in the person's list (an ex-member's diary), just "Personalizado". Renders nothing for
 * catalog games, so it can sit next to any game title.
 */
export function CustomGameBadge({
  game,
  compact,
  className,
}: {
  game: Pick<Game, "custom_club_id"> | null | undefined;
  /** Just "Personalizado": inside the club's own screens the club goes without saying. */
  compact?: boolean;
  className?: string;
}) {
  const { clubs } = useClub();
  if (!game?.custom_club_id) return null;
  const club = clubs.find((item) => item.id === game.custom_club_id);
  const label = club && !compact ? `Personalizado · ${club.name}` : "Personalizado";
  return (
    <span
      title={club ? `Jogo adicionado pelo ${club.name}. Só membros do clube veem.` : "Jogo personalizado de um clube."}
      className={cn(
        "inline-flex max-w-full items-start gap-1 rounded-[0.625rem] bg-fill-3 px-2 py-0.5 text-left text-caption1 font-medium text-label-2",
        className,
      )}
    >
      <Lock aria-hidden className="mt-[0.2em] size-3 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
    </span>
  );
}
