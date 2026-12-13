"use client";

import { Search } from "lucide-react";
import { useCatalogGames, useHasRatedGames, useSearchAll, type CatalogFilters } from "@clube-do-jogo/client";
import { isSearchableQuery } from "@clube-do-jogo/data";
import { exploreSource } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { CatalogPending } from "@/components/catalog-pending";
import { GameCollectionSkeleton } from "@/components/game/game-card";
import { Button } from "@/components/ui/button";
import { ChipRow } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { CommunityMatches } from "./all-results";
import { CatalogGames } from "./catalog-games";
import { FilterMenu } from "./filter-menu";
import { knownFilterValue, SEARCH_GAME_ORDERS, SEARCH_GENRES, SEARCH_YEARS, type SearchKind } from "@clube-do-jogo/domain/catalog-taxonomy";
import { CONSOLES } from "./filters";
import { PagedResults } from "./paged-results";

function NoGames({ search, filtered, onKind }: { search: string; filtered: boolean; onKind: (kind: SearchKind) => void }) {
  const { data, isPlaceholderData } = useSearchAll(search, isSearchableQuery(search));
  return (
    <div className="space-y-8">
      <EmptyState
        compact
        icon={<Search />}
        title="Nenhum jogo encontrado"
        message={filtered ? "Tente remover um filtro ou buscar por outro nome." : "Confira o nome ou busque por gênero ou console."}
        action={
          filtered && (
            <Button variant="tinted" onClick={() => replaceUrlParams({ console: null, genero: null, ano: null })}>
              Limpar filtros
            </Button>
          )
        }
      />
      {data && !isPlaceholderData && <CommunityMatches found={data} onKind={onKind} />}
    </div>
  );
}

export function GamesResults({ search, onKind }: { search: string; onKind: (kind: SearchKind) => void }) {
  const { isDemo, user } = useAppPick("isDemo", "user");
  const params = useUrlParams();
  const hasRatedGames = useHasRatedGames();
  const chosen = exploreSource(params.get("ordem") ?? "");
  const filters: CatalogFilters = {
    search,
    source: hasRatedGames === false && chosen === "rated" ? "recent" : chosen,
    platform: knownFilterValue(CONSOLES, params.get("console")),
    genre: knownFilterValue(SEARCH_GENRES, params.get("genero")),
    year: knownFilterValue(SEARCH_YEARS, params.get("ano")),
  };
  const query = useCatalogGames(filters);
  return (
    <>
      <ChipRow label="Filtros de jogos">
        <FilterMenu label="Console" anyLabel="Todos os consoles" value={filters.platform} options={CONSOLES} onChange={(console) => replaceUrlParams({ console })} />
        <FilterMenu label="Gênero" anyLabel="Todos os gêneros" value={filters.genre} options={SEARCH_GENRES} onChange={(genero) => replaceUrlParams({ genero })} />
        <FilterMenu label="Ano" anyLabel="Todos os anos" value={filters.year} options={SEARCH_YEARS} onChange={(ano) => replaceUrlParams({ ano })} />
        <FilterMenu
          label="Ordem"
          value={filters.source}
          options={SEARCH_GAME_ORDERS.filter(({ value }) => hasRatedGames || value !== "rated")}
          onChange={(ordem) => replaceUrlParams({ ordem: ordem === "recent" ? null : ordem })}
        />
      </ChipRow>
      <div className="min-h-[60svh]">
        <PagedResults
          query={query}
          errorTitle="Não foi possível carregar os jogos"
          skeleton={<GameCollectionSkeleton count={12} />}
          empty={<NoGames search={search} filtered={Boolean(filters.platform || filters.genre || filters.year)} onKind={onKind} />}
        >
          {(games) => <CatalogGames games={games} />}
        </PagedResults>
      </div>
      {!isDemo && user && <CatalogPending query={search} onPublished={() => void query.refetch()} />}
    </>
  );
}
