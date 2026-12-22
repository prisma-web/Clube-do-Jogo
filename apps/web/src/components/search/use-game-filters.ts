"use client";

import { useHasRatedGames, type CatalogFilters } from "@clube-do-jogo/client";
import { exploreOrder, type GamesOrder } from "@clube-do-jogo/domain";
import { knownFilterValue, SEARCH_GAME_ORDERS, SEARCH_GENRES, SEARCH_YEARS } from "@clube-do-jogo/domain/catalog-taxonomy";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { CONSOLES } from "./filters";

export function useGameFilters(search: string) {
  const params = useUrlParams();
  const hasRatedGames = useHasRatedGames();
  const chosen = exploreOrder(params.get("ordem") ?? "");
  const announced = chosen === "announced" && !search;
  const source = chosen === "announced" ? "recent" : chosen;
  const filters: CatalogFilters = {
    search,
    source: hasRatedGames === false && source === "rated" ? "recent" : source,
    platform: knownFilterValue(CONSOLES, params.get("console")),
    genre: knownFilterValue(SEARCH_GENRES, params.get("genero")),
    year: knownFilterValue(SEARCH_YEARS, params.get("ano")),
  };
  const order: GamesOrder = announced ? "announced" : filters.source;
  return {
    filters,
    announced,
    order,
    orders: SEARCH_GAME_ORDERS.filter(({ value }) => (hasRatedGames || value !== "rated") && (!search || value !== "announced")),
    setOrder: (ordem: GamesOrder | "") => replaceUrlParams({ ordem: ordem === "recent" ? null : ordem }),
  };
}

export const setGameConsole = (console: string) => replaceUrlParams({ console: console || null });
export const setGenre = (genero: string) => replaceUrlParams({ genero: genero || null });
export const setYear = (ano: string) => replaceUrlParams({ ano: ano || null });
export const clearFilters = () => replaceUrlParams({ console: null, genero: null, ano: null });
