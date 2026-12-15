"use client";

import { Search } from "lucide-react";
import { useCatalogGames, useHasRatedGames, useSearchAll, type CatalogFilters } from "@clube-do-jogo/client";
import { isSearchableQuery } from "@clube-do-jogo/data";
import { exploreOrder } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { CatalogPending } from "@/components/catalog-pending";
import { GameCollectionSkeleton } from "@/components/game/game-card";
import { Button } from "@/components/ui/button";
import { ChipRow } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { CommunityMatches } from "./all-results";
import { AnnouncedGames } from "./announced-games";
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

function CatalogResults({ search, filters, onKind }: { search: string; filters: CatalogFilters; onKind: (kind: SearchKind) => void }) {
  const { isDemo, user } = useAppPick("isDemo", "user");
  const query = useCatalogGames(filters);
  return (
    <>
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

export function GamesResults({ search, onKind }: { search: string; onKind: (kind: SearchKind) => void }) {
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
  return (
    <>
      <ChipRow label="Filtros de jogos">
        {!announced && (
          <>
            <FilterMenu label="Console" anyLabel="Todos os consoles" value={filters.platform} options={CONSOLES} onChange={(console) => replaceUrlParams({ console })} />
            <FilterMenu label="Gênero" anyLabel="Todos os gêneros" value={filters.genre} options={SEARCH_GENRES} onChange={(genero) => replaceUrlParams({ genero })} />
            <FilterMenu label="Ano" anyLabel="Todos os anos" value={filters.year} options={SEARCH_YEARS} onChange={(ano) => replaceUrlParams({ ano })} />
          </>
        )}
        <FilterMenu
          label="Ordem"
          value={announced ? "announced" : filters.source}
          options={SEARCH_GAME_ORDERS.filter(({ value }) => (hasRatedGames || value !== "rated") && (!search || value !== "announced"))}
          onChange={(ordem) => replaceUrlParams({ ordem: ordem === "recent" ? null : ordem })}
        />
      </ChipRow>
      {announced ? <AnnouncedGames /> : <CatalogResults search={search} filters={filters} onKind={onKind} />}
    </>
  );
}
