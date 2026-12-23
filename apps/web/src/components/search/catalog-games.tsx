"use client";

import { useMemo } from "react";
import { Star } from "lucide-react";
import { formatAverageRating, type RatingScale } from "@clube-do-jogo/domain";
import { GameCollection, type GameEntry } from "@/components/game/game-card";
import { CoverGrid } from "@/components/home/desktop/cover-grid";
import { useRatingScale } from "@/hooks/use-rating-scale";
import type { Game } from "@/lib/types";
import { useCoverGrid } from "./use-cover-grid";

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

const COVERS_IN_VIEW = 4;

export function CatalogGames({ games }: { games: readonly Game[] }) {
  const [scale] = useRatingScale();
  const covers = useCoverGrid();
  const entries = useMemo(() => games.map((game) => gameEntry(game, scale)), [games, scale]);
  const tiles = useMemo(
    () =>
      entries.map(({ game, meta }, index) => ({
        key: game.id,
        game: games[index],
        meta: (
          <>
            {game.release_year && <span className="tabular">{game.release_year}</span>}
            {meta}
          </>
        ),
      })),
    [entries, games],
  );
  return covers ? <CoverGrid tiles={tiles} /> : <GameCollection entries={entries} eagerCovers={COVERS_IN_VIEW} />;
}
