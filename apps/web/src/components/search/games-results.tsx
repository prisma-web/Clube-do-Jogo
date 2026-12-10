"use client";

import { Search } from "lucide-react";
import { isSearchableQuery, queryKeys } from "@clube-do-jogo/data";
import { exploreSource } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { CatalogPending } from "@/components/catalog-pending";
import { GameCollectionSkeleton } from "@/components/game/game-card";
import { Button } from "@/components/ui/button";
import { ChipRow } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { useHasRatedGames } from "@/hooks/use-has-rated-games";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { CommunityMatches, useSearchAll } from "./all-results";
import { CatalogGames, readGamesPage, type GameSearch } from "./catalog-games";
import { FilterMenu } from "./filter-menu";
import { knownFilterValue, SEARCH_GAME_ORDERS, SEARCH_GENRES, SEARCH_YEARS, type SearchKind } from "@clube-do-jogo/domain/catalog-taxonomy";
import { CONSOLES } from "./filters";
import { PagedResults } from "./paged-results";
import { usePagedQuery } from "./use-paged-query";

function NoGames({ search, filtered, onKind }: { search: string; filtered: boolean; onKind: (kind: SearchKind) => void }) {
  const { data, isPlaceholder } = useSearchAll(search, isSearchableQuery(search));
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
      {data && !isPlaceholder && <CommunityMatches found={data} onKind={onKind} />}
    </div>
  );
}

export function GamesResults({ search, onKind }: { search: string; onKind: (kind: SearchKind) => void }) {
  const { isDemo, user } = useApp();
  const params = useUrlParams();
  const hasRatedGames = useHasRatedGames(true);
  const chosen = exploreSource(params.get("ordem") ?? "");
  const filters: GameSearch = {
    search,
    source: hasRatedGames === false && chosen === "rated" ? "recent" : chosen,
    platform: knownFilterValue(CONSOLES, params.get("console")),
    genre: knownFilterValue(SEARCH_GENRES, params.get("genero")),
    year: knownFilterValue(SEARCH_YEARS, params.get("ano")),
  };
  const query = usePagedQuery(queryKeys.discover(Object.values(filters)), (offset) => readGamesPage(filters, { isDemo, offset }));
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
      {!isDemo && user && <CatalogPending query={search} onPublished={query.refresh} />}
    </>
  );
}
