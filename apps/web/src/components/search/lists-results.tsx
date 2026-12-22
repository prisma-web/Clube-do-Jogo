"use client";

import { ListOrdered } from "lucide-react";
import { useCommunityLists } from "@clube-do-jogo/client";
import { ChipRow } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { CommunityLists, CommunityListsSkeleton } from "./community-results";
import { FilterColumn, FilterGroup } from "./filter-column";
import { FilterMenu } from "./filter-menu";
import { knownFilterValue, SEARCH_GENRES, SEARCH_LIST_ORDERS, SEARCH_YEARS } from "@clube-do-jogo/domain/catalog-taxonomy";
import { PagedResults } from "./paged-results";
import { setGenre, setYear } from "./use-game-filters";

function useListFilters() {
  const params = useUrlParams();
  return {
    genre: knownFilterValue(SEARCH_GENRES, params.get("genero")),
    year: knownFilterValue(SEARCH_YEARS, params.get("ano")),
    sort: params.get("ordem") === "size" ? ("size" as const) : ("recent" as const),
  };
}

export function ListOrderMenu() {
  const { sort } = useListFilters();
  return (
    <FilterMenu label="Ordem" value={sort} options={SEARCH_LIST_ORDERS} onChange={(ordem) => replaceUrlParams({ ordem: ordem === "recent" ? null : ordem })} />
  );
}

export function ListFilterColumn() {
  const { genre, year } = useListFilters();
  return (
    <FilterColumn label="Filtros de listas">
      <FilterGroup label="Gênero" more="Mais gêneros" value={genre} options={SEARCH_GENRES} onChange={setGenre} />
      <FilterGroup label="Ano" more="Mais anos" value={year} options={SEARCH_YEARS} onChange={setYear} />
    </FilterColumn>
  );
}

export function ListsResults({ search }: { search: string }) {
  const { genre, year } = useListFilters();
  return (
    <>
      <ChipRow label="Filtros de listas">
        <FilterMenu label="Gênero" anyLabel="Todos os gêneros" value={genre} options={SEARCH_GENRES} onChange={setGenre} />
        <FilterMenu label="Ano" anyLabel="Todos os anos" value={year} options={SEARCH_YEARS} onChange={setYear} />
        <ListOrderMenu />
      </ChipRow>
      <ListsFound search={search} />
    </>
  );
}

export function ListsFound({ search }: { search: string }) {
  const { genre, year, sort } = useListFilters();
  const query = useCommunityLists({ search, genre, year, sort });
  return (
    <div className="min-h-[60svh]">
      <PagedResults
        query={query}
        errorTitle="Não foi possível carregar as listas"
        skeleton={<CommunityListsSkeleton />}
        empty={
          <EmptyState
            icon={<ListOrdered />}
            title="Nenhuma lista encontrada"
            message={search || genre || year ? "Tente outra palavra ou remova um filtro." : "As listas públicas aparecem aqui."}
          />
        }
      >
        {(lists) => <CommunityLists lists={lists} />}
      </PagedResults>
    </div>
  );
}
