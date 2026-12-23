"use client";

import { Search } from "lucide-react";
import { useCatalogGames, useSearchAll, type CatalogFilters } from "@clube-do-jogo/client";
import { isSearchableQuery } from "@clube-do-jogo/data";
import type { Game } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { CatalogPending } from "@/components/catalog-pending";
import { Button } from "@/components/ui/button";
import { ChipRow } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { CommunityMatches } from "./all-results";
import { AnnouncedGames } from "./announced-games";
import { CatalogGames } from "./catalog-games";
import { FilterMenu } from "./filter-menu";
import { GamesSkeleton } from "./games-skeleton";
import { SEARCH_GENRES, SEARCH_YEARS, type SearchKind } from "@clube-do-jogo/domain/catalog-taxonomy";
import { FilterColumn, FilterGroup } from "./filter-column";
import { CONSOLES, CONSOLES_BY_USE } from "./filters";
import { PagedResults } from "./paged-results";
import { clearFilters, setGameConsole, setGenre, setYear, useGameFilters } from "./use-game-filters";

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
            <Button variant="tinted" onClick={clearFilters}>
              Limpar filtros
            </Button>
          )
        }
      />
      {data && !isPlaceholderData && <CommunityMatches found={data} onKind={onKind} />}
    </div>
  );
}

const unfiltered = ({ search, source, genre, platform, year }: CatalogFilters) =>
  source === "recent" && !search && !genre && !platform && !year;

function CatalogResults({ search, filters, onKind, seed }: GamesProps & { filters: CatalogFilters }) {
  const { isDemo, user } = useAppPick("isDemo", "user");
  const query = useCatalogGames(filters);
  const seeded = seed && !query.items && !query.error && unfiltered(filters);
  return (
    <>
      <div className="min-h-[60svh]">
        <PagedResults
          query={seeded ? { items: seed, error: null, isFetching: true, isPlaceholderData: false, refetch: query.refetch } : query}
          errorTitle="Não foi possível carregar os jogos"
          skeleton={<GamesSkeleton count={12} />}
          empty={<NoGames search={search} filtered={Boolean(filters.platform || filters.genre || filters.year)} onKind={onKind} />}
        >
          {(games) => <CatalogGames games={games} />}
        </PagedResults>
      </div>
      {!isDemo && user && <CatalogPending query={search} onPublished={() => void query.refetch()} />}
    </>
  );
}

type GamesProps = { search: string; onKind: (kind: SearchKind) => void; seed: readonly Game[] | null };

export function GameOrderMenu({ search }: { search: string }) {
  const { order, orders, setOrder } = useGameFilters(search);
  return <FilterMenu label="Ordem" value={order} options={orders} onChange={setOrder} />;
}

export function GamesResults({ search, onKind, seed }: GamesProps) {
  const { filters, announced } = useGameFilters(search);
  return (
    <>
      <ChipRow label="Filtros de jogos">
        {!announced && (
          <>
            <FilterMenu label="Console" anyLabel="Todos os consoles" value={filters.platform} options={CONSOLES} onChange={setGameConsole} />
            <FilterMenu label="Gênero" anyLabel="Todos os gêneros" value={filters.genre} options={SEARCH_GENRES} onChange={setGenre} />
            <FilterMenu label="Ano" anyLabel="Todos os anos" value={filters.year} options={SEARCH_YEARS} onChange={setYear} />
          </>
        )}
        <GameOrderMenu search={search} />
      </ChipRow>
      {announced ? <AnnouncedGames /> : <CatalogResults search={search} filters={filters} onKind={onKind} seed={seed} />}
    </>
  );
}

const DESKTOP_YEARS = SEARCH_YEARS.filter(({ value }) => Number(value) <= new Date().getFullYear() + 1);

export function GameFilterColumn({ search }: { search: string }) {
  const { filters } = useGameFilters(search);
  return (
    <FilterColumn label="Filtros de jogos">
      <FilterGroup label="Console" more="Mais consoles" value={filters.platform} options={CONSOLES_BY_USE} onChange={setGameConsole} />
      <FilterGroup label="Gênero" more="Mais gêneros" value={filters.genre} options={SEARCH_GENRES} onChange={setGenre} />
      <FilterGroup label="Ano" more="Mais anos" value={filters.year} options={filters.year > (DESKTOP_YEARS[0]?.value ?? "") ? SEARCH_YEARS : DESKTOP_YEARS} onChange={setYear} />
    </FilterColumn>
  );
}

export function DesktopGames({ search, onKind, seed }: GamesProps) {
  const { filters, announced } = useGameFilters(search);
  return announced ? <AnnouncedGames /> : <CatalogResults search={search} filters={filters} onKind={onKind} seed={seed} />;
}
