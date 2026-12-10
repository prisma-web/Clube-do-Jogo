"use client";

import { Lock } from "lucide-react";
import { customGameLabels } from "@clube-do-jogo/domain";
import { useClub } from "@/components/club-provider";
import type { Game } from "@/lib/types";
import { cn } from "@/lib/utils";

export function CustomGameBadge({
  game,
  compact,
  className,
}: {
  game: Pick<Game, "custom_club_id"> | null | undefined;
  compact?: boolean;
  className?: string;
}) {
  const { clubs } = useClub();
  if (!game?.custom_club_id) return null;
  const club = clubs.find((item) => item.id === game.custom_club_id);
  const label = customGameLabels.badge(compact ? null : club?.name);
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
