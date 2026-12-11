"use client";

import { useMemo } from "react";
import { Star } from "lucide-react";
import { formatAverageRating, type RatingScale } from "@clube-do-jogo/domain";
import { GameCollection, type GameEntry } from "@/components/game/game-card";
import { useRatingScale } from "@/hooks/use-rating-scale";
import type { Game } from "@/lib/types";

function gameEntry(game: Game, scale: RatingScale): GameEntry {
  const rating = game.average_rating != null ? formatAverageRating(game.average_rating / 10, scale) : null;
  return {
    game: { ...game, image_url: game.image_url ?? null },
    meta: rating && (
      <span role="img" className="inline-flex items-center gap-0.5" aria-label={`Nota ${rating} de ${scale}`}>
        <Star aria-hidden className="rating-star size-3 fill-current" />
        <span className="tabular">{rating}</span>
      </span>
    ),
  };
}

export function CatalogGames({ games }: { games: readonly Game[] }) {
  const [scale] = useRatingScale();
  const entries = useMemo(() => games.map((game) => gameEntry(game, scale)), [games, scale]);
  return <GameCollection entries={entries} />;
}
