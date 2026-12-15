"use client";

import { useEffect, useState } from "react";
import { useDebouncedValue } from "@clube-do-jogo/client";
import { useBusyHint } from "@/hooks/use-busy-hint";
import { searchCustomGames } from "@clube-do-jogo/data";
import { matchesSearch, withCustomGames } from "@clube-do-jogo/domain";
import { apiFetch } from "@/lib/api-client";
import { createDataPort } from "@/lib/supabase/client";
import type { Game } from "@/lib/types";
import { readJsonResponse, userErrorMessage } from "@/lib/user-errors";

interface GameSearch {
  term: string;
  games: Game[];
  error?: string;
}

const FAILED = "Não foi possível buscar jogos agora.";

async function findGames(term: string, isDemo: boolean, clubId?: string): Promise<Game[]> {
  if (isDemo) {
    const { demoGames } = await import("@/lib/demo-data");
    return demoGames.filter((game) => matchesSearch(game, term));
  }
  const [custom, catalog] = await Promise.all([
    searchCustomGames(createDataPort().database, term, clubId ? [clubId] : null).catch(() => []),
    readJsonResponse<Game[]>(apiFetch(`/api/search?q=${encodeURIComponent(term)}`), FAILED),
  ]);
  return withCustomGames(custom, Array.isArray(catalog) ? catalog : []);
}

export function useGameSearch(text: string, { isDemo, clubId }: { isDemo: boolean; clubId?: string }) {
  const typed = text.trim();
  const term = useDebouncedValue(typed, 300);
  const [found, setFound] = useState<GameSearch | null>(null);
  useEffect(() => {
    if (term.length < 2) return;
    let current = true;
    findGames(term, isDemo, clubId)
      .then((games) => current && setFound({ term, games }))
      .catch((error) => current && setFound({ term, games: [], error: userErrorMessage(error, FAILED) }));
    return () => {
      current = false;
    };
  }, [clubId, isDemo, term]);
  const active = typed.length >= 2;
  const search = active ? found : null;
  const waiting = active && found?.term !== typed;
  return { active, search, waiting, busy: useBusyHint(waiting) };
}
