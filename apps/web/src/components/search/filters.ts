import { discoverSourceLabels, type CatalogDiscoverSource } from "@clube-do-jogo/domain";
import { platformCatalog } from "@clube-do-jogo/domain/catalog-taxonomy";
import type { ListSort } from "@clube-do-jogo/data";

export interface FilterOption<T extends string = string> {
  value: T;
  label: string;
}

export const SEARCH_KINDS = ["jogos", "tudo", "listas", "pessoas"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export const GENRES: readonly FilterOption[] = [
  { value: "12", label: "RPG" },
  { value: "31", label: "Aventura" },
  { value: "32", label: "Indie" },
  { value: "8", label: "Plataforma" },
  { value: "9", label: "Puzzle" },
  { value: "15", label: "Estratégia" },
  { value: "5", label: "Tiro" },
];

export const CONSOLES: readonly FilterOption[] = platformCatalog.map(({ id, name }) => ({ value: String(id), label: name }));

const FIRST_YEAR = 1980;
const lastYear = new Date().getFullYear() + 2;
export const YEARS: readonly FilterOption[] = Array.from({ length: lastYear - FIRST_YEAR + 1 }, (_, index) => {
  const year = String(lastYear - index);
  return { value: year, label: year };
});

export const GAME_ORDERS = (Object.keys(discoverSourceLabels) as CatalogDiscoverSource[]).map((value) => ({
  value,
  label: discoverSourceLabels[value],
}));

export const LIST_ORDERS: readonly FilterOption<ListSort>[] = [
  { value: "recent", label: "Mais recentes" },
  { value: "size", label: "Mais jogos" },
];

export const knownValue = (options: readonly FilterOption[], value: string | null) =>
  options.some((option) => option.value === value) ? value! : "";
