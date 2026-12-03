"use client";

import { useMemo } from "react";
import { readNotedGames, type NotedGame } from "@clube-do-jogo/data";
import { genreLabels } from "@clube-do-jogo/domain";
import { gamePlatformIds } from "@clube-do-jogo/domain/catalog-taxonomy";
import { useFavorites } from "@/components/diary/favorites-editor";
import { useDiary } from "@/components/diary/scope";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { diaryKeys, fetchShelves, type DiaryGame, type ShelfEntry } from "@/lib/diary";

function withFacets(game: DiaryGame): DiaryGame {
  return { ...game, genres: genreLabels(game.genres), platform_ids: gamePlatformIds(game) };
}

export function useLibrary() {
  const { supabase, userId, isDemo } = useDiary();
  const shelves = useStaleQuery<ShelfEntry[]>(
    diaryKeys.shelves(userId || ""),
    () => (isDemo ? Promise.resolve([]) : fetchShelves(supabase, userId!)),
    Boolean(userId),
  );
  const favorites = useFavorites(userId);

  const entries = useMemo(() => (shelves.data || []).map((entry) => ({ ...entry, game: withFacets(entry.game) })), [shelves.data]);
  const favoriteIds = useMemo(() => new Set((favorites.data || []).map((entry) => entry.game.id)), [favorites.data]);
  const everything = useMemo(() => {
    const shelved = new Set(entries.map((entry) => entry.game.id));
    const onlyFavorites = (favorites.data || [])
      .filter((entry) => !shelved.has(entry.game.id))
      .map<ShelfEntry>((entry) => ({
        game: withFacets(entry.game),
        status: "want",
        updated_at: entry.created_at,
        rating: null,
        liked: false,
      }));
    return [...entries, ...onlyFavorites];
  }, [entries, favorites.data]);

  return { shelves, favorites, entries, everything, favoriteIds };
}

export function useNotedGames() {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<NotedGame[]>(
    diaryKeys.notedGames(userId || ""),
    () => (isDemo ? Promise.resolve([]) : readNotedGames(supabase, userId!)),
    Boolean(userId),
    { staleTime: 0, isEmpty: (games) => games.length === 0 },
  );
}
