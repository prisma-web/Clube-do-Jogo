import type { ListSort } from '@clube-do-jogo/data';
import { discoverSourceLabels, type CatalogDiscoverSource } from '@clube-do-jogo/domain';
import { platformCatalog } from '@clube-do-jogo/domain/catalog-taxonomy';

export type SearchKind = 'jogos' | 'tudo' | 'listas' | 'pessoas';

export interface CatalogFilters {
  genre: number | null;
  platform: number | null;
  year: number | null;
}

export type FilterOption<T> = { value: T; label: string };

export const NO_FILTERS: CatalogFilters = { genre: null, platform: null, year: null };

export const SEARCH_KINDS: ReadonlyArray<FilterOption<SearchKind>> = [
  { value: 'jogos', label: 'Jogos' },
  { value: 'tudo', label: 'Tudo' },
  { value: 'listas', label: 'Listas' },
  { value: 'pessoas', label: 'Pessoas' },
];

export const GAME_ORDERS = (Object.keys(discoverSourceLabels) as CatalogDiscoverSource[])
  .map(value => ({ value, label: discoverSourceLabels[value] }));

export const LIST_ORDERS: ReadonlyArray<FilterOption<ListSort>> = [
  { value: 'recent', label: 'Mais recentes' },
  { value: 'size', label: 'Mais jogos' },
];

export const GENRE_OPTIONS: ReadonlyArray<FilterOption<number | null>> = [
  { value: null, label: 'Todos' },
  { value: 12, label: 'RPG' },
  { value: 31, label: 'Aventura' },
  { value: 32, label: 'Indie' },
  { value: 8, label: 'Plataforma' },
  { value: 9, label: 'Puzzle' },
  { value: 15, label: 'Estratégia' },
  { value: 5, label: 'Tiro' },
];

export const PLATFORM_OPTIONS: ReadonlyArray<FilterOption<number | null>> = [
  { value: null, label: 'Todos' },
  ...platformCatalog.map(({ id, name }) => ({ value: id, label: name })),
];

const FIRST_YEAR = 1980;
const lastYear = new Date().getFullYear() + 2;

export const YEAR_OPTIONS: ReadonlyArray<FilterOption<number | null>> = [
  { value: null, label: 'Todos' },
  ...Array.from({ length: lastYear - FIRST_YEAR + 1 }, (_, index) => ({ value: lastYear - index, label: String(lastYear - index) })),
];

export function pickOption<T>(options: ReadonlyArray<FilterOption<T>>, value: unknown): T {
  return (options.find(option => option.value === value) ?? options[0]).value;
}
