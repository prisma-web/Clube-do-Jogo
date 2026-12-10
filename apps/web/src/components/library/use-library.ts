"use client";

import { useMemo } from "react";
import { genreLabels, libraryEntries } from "@clube-do-jogo/domain";
import { gamePlatformIds } from "@clube-do-jogo/domain/catalog-taxonomy";
import { useFavorites } from "@/components/diary/favorites-editor";
import { useDiary } from "@/components/diary/scope";
import { useShelves } from "@/components/diary/use-shelves";
import type { DiaryGame } from "@clube-do-jogo/data";

function withFacets(game: DiaryGame): DiaryGame {
  return { ...game, genres: genreLabels(game.genres), platform_ids: gamePlatformIds(game) };
}

export function useLibrary() {
  const { userId } = useDiary();
  const shelves = useShelves();
  const favorites = useFavorites(userId);

  const entries = useMemo(() => (shelves.data || []).map((entry) => ({ ...entry, game: withFacets(entry.game) })), [shelves.data]);
  const favoriteIds = useMemo(() => new Set((favorites.data || []).map((entry) => entry.game.id)), [favorites.data]);
  const everything = useMemo(
    () => libraryEntries<DiaryGame>(entries, (favorites.data || []).map((entry) => ({ ...entry, game: withFacets(entry.game) }))),
    [entries, favorites.data],
  );

  return { shelves, favorites, entries, everything, favoriteIds };
}

