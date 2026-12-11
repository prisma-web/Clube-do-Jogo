"use client";

import { ListOrdered } from "lucide-react";
import { useCommunityLists } from "@clube-do-jogo/client";
import { ChipRow } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { CommunityLists, CommunityListsSkeleton } from "./community-results";
import { FilterMenu } from "./filter-menu";
import { knownFilterValue, SEARCH_GENRES, SEARCH_LIST_ORDERS, SEARCH_YEARS } from "@clube-do-jogo/domain/catalog-taxonomy";
import { PagedResults } from "./paged-results";

export function ListsResults({ search }: { search: string }) {
  const params = useUrlParams();
  const genre = knownFilterValue(SEARCH_GENRES, params.get("genero"));
  const year = knownFilterValue(SEARCH_YEARS, params.get("ano"));
  const sort = params.get("ordem") === "size" ? "size" : "recent";
  const query = useCommunityLists({ search, genre, year, sort });
  return (
    <>
      <ChipRow label="Filtros de listas">
        <FilterMenu label="Gênero" anyLabel="Todos os gêneros" value={genre} options={SEARCH_GENRES} onChange={(genero) => replaceUrlParams({ genero })} />
        <FilterMenu label="Ano" anyLabel="Todos os anos" value={year} options={SEARCH_YEARS} onChange={(ano) => replaceUrlParams({ ano })} />
        <FilterMenu label="Ordem" value={sort} options={SEARCH_LIST_ORDERS} onChange={(ordem) => replaceUrlParams({ ordem: ordem === "recent" ? null : ordem })} />
      </ChipRow>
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
    </>
  );
}
