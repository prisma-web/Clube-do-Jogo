"use client";

import { useMemo } from "react";
import { Star } from "lucide-react";
import type { CatalogDiscoverSource, ExplorePage } from "@clube-do-jogo/domain";
import { gamePlatformIds, genreFilters } from "@clube-do-jogo/domain/catalog-taxonomy";
import { GameCollection, type GameEntry } from "@/components/game/game-card";
import { ratingForScale, useRatingScale, type RatingScale } from "@/hooks/use-rating-scale";
import type { DiscoverItem, Game } from "@/lib/types";
import { readJsonResponse, UserFacingError } from "@/lib/user-errors";

export interface GameSearch {
  search: string;
  source: CatalogDiscoverSource;
  genre: string;
  platform: string;
  year: string;
}

const LOAD_ERROR = "Não foi possível carregar os jogos.";

async function demoGamesPage({ source, search, genre, platform, year }: GameSearch): Promise<ExplorePage<Game>> {
  const { demoGames } = await import("@/lib/demo-data");
  const typed = search.toLocaleLowerCase("pt-BR");
  const matches = (values: readonly string[], patterns: readonly string[]) =>
    values.some((value) => patterns.some((pattern) => value.toLocaleLowerCase("pt-BR").includes(pattern)));
  const items = demoGames
    .filter(
      (game) =>
        (!typed || matches([game.title, ...(game.genres || []), ...(game.platforms || [])], [typed])) &&
        (!genre || matches(game.genres || [], genreFilters[Number(genre)] ?? [])) &&
        (!platform || gamePlatformIds(game).includes(Number(platform))) &&
        (!year || game.release_year === Number(year)),
    )
    .sort((a, b) =>
      source === "rated"
        ? Number(b.average_rating || 0) - Number(a.average_rating || 0)
        : Number(b.release_year || 0) - Number(a.release_year || 0),
    );
  return { items, hasMore: false };
}

export async function readGamesPage(filters: GameSearch, { isDemo, offset = 0, limit = 24 }: { isDemo: boolean; offset?: number; limit?: number }): Promise<ExplorePage<Game>> {
  if (isDemo) return demoGamesPage(filters);
  const params = new URLSearchParams({
    source: filters.source,
    q: filters.search,
    genre: filters.genre,
    platform: filters.platform,
    year: filters.year,
    limit: String(limit),
    offset: String(offset),
  });
  const payload = await readJsonResponse<{ items: DiscoverItem[]; hasMore: boolean }>(fetch(`/api/discover?${params}`), LOAD_ERROR);
  if (!Array.isArray(payload?.items)) throw new UserFacingError(LOAD_ERROR);
  return { items: payload.items.map(({ game }) => game), hasMore: payload.hasMore };
}

function gameEntry(game: Game, scale: RatingScale): GameEntry {
  const rating =
    game.average_rating != null
      ? ratingForScale(game.average_rating / 10, scale).toLocaleString("pt-BR", { maximumFractionDigits: 1 })
      : null;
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
