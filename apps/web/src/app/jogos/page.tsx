"use client";
import { discoverSourceLabels, exploreSource } from "@clube-do-jogo/domain";
import { gamePlatformIds } from "@clube-do-jogo/domain/catalog-taxonomy";
import { useClub } from "@/components/club-provider";
import { CatalogPending } from "@/components/catalog-pending";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, CloudOff, Search, SlidersHorizontal, Disc3, Star, Users, X } from "lucide-react";
import { shiftMonth } from "@/lib/utils";
import type { DiscoverItem, DiscoverSource } from "@/lib/types";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { useApp } from "@/components/app-provider";
import { GameCollection, GameCollectionSkeleton, type GameEntry } from "@/components/game/game-card";
import { GameViewSwitch } from "@/components/game/game-display";
import { Badge } from "@/components/ui/badge";
import { Button, IconButton } from "@/components/ui/button";
import { Chip, ChipRow } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/select";
import { Page } from "@/components/ui/page";
import { SearchField } from "@/components/ui/search-field";
import { Sheet } from "@/components/ui/sheet";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import { TextField } from "@/components/ui/text-field";
import { cn } from "@/lib/utils";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { ratingForScale, useRatingScale, type RatingScale } from "@/hooks/use-rating-scale";
import { clientLocalDevelopment } from "@/lib/local-preview";
import {
  readJsonResponse,
  UserFacingError,
  userErrorMessage,
} from "@/lib/user-errors";

const sources: Array<{
  value: DiscoverSource;
  label: string;
  Icon: typeof Star;
}> = [
  { value: "recent", label: discoverSourceLabels.recent, Icon: Disc3 },
  { value: "rated", label: discoverSourceLabels.rated, Icon: Star },
  { value: "anticipated", label: discoverSourceLabels.anticipated, Icon: CalendarClock },
];
const localCatalogPreview =
  clientLocalDevelopment() &&
  process.env.NEXT_PUBLIC_LOCAL_CATALOG_FULLSTACK === "true";

const genres = [
  { value: "", label: "Todos" },
  { value: "12", label: "RPG" },
  { value: "31", label: "Aventura" },
  { value: "32", label: "Indie" },
  { value: "8", label: "Plataforma" },
  { value: "9", label: "Puzzle" },
  { value: "15", label: "Estratégia" },
  { value: "5", label: "Tiro" },
];
const platforms = [
  { value: "", label: "Todas" },
  { value: "6", label: "PC" },
  { value: "167", label: "PlayStation 5" },
  { value: "169", label: "Xbox Series" },
  { value: "130", label: "Nintendo Switch" },
];

async function demoDiscover(
  source: DiscoverSource,
  query: string,
  genre: string,
  platform: string,
  year: string,
): Promise<DiscoverItem[]> {
  const { demoGames, demoProfiles } = await import("@/lib/demo-data");
  let games = [...demoGames];
  const normalized = query.toLocaleLowerCase("pt-BR");
  if (normalized)
    games = games.filter((game) =>
      [game.title, ...(game.genres || []), ...(game.platforms || [])].some(
        (value) => value.toLocaleLowerCase("pt-BR").includes(normalized),
      ),
    );
  if (genre)
    games = games.filter((game) =>
      (game.genres || []).some((value) =>
        value
          .toLocaleLowerCase("pt-BR")
          .includes(
            genres
              .find((option) => option.value === genre)?.label
              .toLocaleLowerCase("pt-BR") || "",
          ),
      ),
    );
  if (platform)
    games = games.filter((game) =>
      gamePlatformIds(game).includes(Number(platform)),
    );
  if (year) games = games.filter((game) => game.release_year === Number(year));
  if (source === "rated" || source === "popular")
    games.sort(
      (a, b) => Number(b.average_rating || 0) - Number(a.average_rating || 0),
    );
  if (source === "recent" || source === "anticipated")
    games.sort(
      (a, b) => Number(b.release_year || 0) - Number(a.release_year || 0),
    );
  if (source === "friends")
    return games.map((game, index) => ({
      game,
      activityCount: 1 + (index % 4),
      people: demoProfiles
        .slice(1, 2 + (index % 3))
        .map((profile) => profile.name || "Membro"),
    }));
  if (source === "ranking")
    return games.map((game, index) => ({
      game,
      activityCount: 1 + (index % 5),
      addedAt: new Date(Date.now() - index * 3_600_000).toISOString(),
    }));
  return games.map((game) => ({ game }));
}

type DiscoverPage = { items: DiscoverItem[]; hasMore: boolean };

async function readDiscoverPage(
  params: URLSearchParams,
  fallback: string,
): Promise<DiscoverPage> {
  const payload = await readJsonResponse<DiscoverPage>(
    fetch(`/api/discover?${params}`),
    fallback,
  );
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.items))
    throw new UserFacingError(fallback);
  return payload;
}

const YEAR_PATTERN = /^\d{4}$/;

function appendPage(current: DiscoverPage | undefined, page: DiscoverPage): DiscoverPage {
  const items = current?.items || [];
  const known = new Set(items.map((item) => item.game.id));
  return { items: [...items, ...page.items.filter((item) => !known.has(item.game.id))], hasMore: page.hasMore };
}

function keepLoadedPages(fresh: DiscoverPage, current: DiscoverPage | undefined): DiscoverPage {
  if (!current || current.items.length <= fresh.items.length) return fresh;
  return appendPage(fresh, { items: current.items.slice(fresh.items.length), hasMore: current.hasMore });
}

function discoverEntry({ game, activityCount, people }: DiscoverItem, scale: RatingScale): GameEntry {
  const rating =
    game.average_rating != null
      ? ratingForScale(game.average_rating / 10, scale).toLocaleString("pt-BR", { maximumFractionDigits: 1 })
      : null;
  return {
    game: { ...game, image_url: game.image_url ?? null },
    meta: (
      <>
        {rating && (
          <span role="img" className="inline-flex items-center gap-0.5" aria-label={`Nota ${rating} de ${scale}`}>
            <Star aria-hidden className="rating-star size-3 fill-current" />
            <span className="tabular">{rating}</span>
          </span>
        )}
        {!!activityCount && (
          <span
            role="img"
            className="inline-flex items-center gap-0.5"
            title={people?.join(", ")}
            aria-label={`${activityCount} ${activityCount === 1 ? "pessoa" : "pessoas"} do clube`}
          >
            <Users aria-hidden className="size-3" />
            <span className="tabular">{activityCount}</span>
          </span>
        )}
      </>
    ),
  };
}

export default function AllGamesPage() {
  const { clubId } = useClub();
  const { isDemo, selectedMonth, user } = useApp();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [scale] = useRatingScale();
  const [savedSource, setSource, sourceReady] = usePersistentState<DiscoverSource>(
    "discover:source:v2",
    "recent",
  );
  const source = localCatalogPreview && savedSource === "rated" ? "recent" : exploreSource(savedSource);
  const params = useUrlParams();
  const urlSearch = params.get("q") || "";
  const searchInput = useRef<HTMLInputElement>(null);
  const linkOrder = params.get("ordem");
  const linkSearch = params.get("buscar");
  const linkFilters = params.get("filtros");
  useEffect(() => {
    if (!linkOrder && !linkSearch && !linkFilters) return;
    queueMicrotask(() => {
      if (sources.some((item) => item.value === linkOrder)) setSource(linkOrder as DiscoverSource);
      if (linkFilters) setFiltersOpen(true);
      if (linkSearch) searchInput.current?.focus();
      replaceUrlParams({ ordem: null, buscar: null, filtros: null });
    });
  }, [linkFilters, linkOrder, linkSearch, setSource]);
  const [typedSearch, setDraftSearch] = useState<string | null>(null);
  const draftSearch = typedSearch ?? urlSearch;
  const debouncedSearch = useDebouncedValue(draftSearch.trim(), 350);
  const search = typedSearch === null ? urlSearch.trim() : debouncedSearch;
  useEffect(() => {
    if (typedSearch !== null) replaceUrlParams({ q: search || null });
  }, [search, typedSearch]);
  const [genre, setGenre, genreReady] = usePersistentState("discover:genre", "");
  const [platform, setPlatform, platformReady] = usePersistentState("discover:platform", "");
  const [year, setYear, yearReady] = usePersistentState("discover:year", "");
  const [yearTyped, setYearTyped] = useState(false);
  const debouncedYear = useDebouncedValue(year.trim(), 450);
  const settledYear = yearTyped ? debouncedYear : year.trim();
  const yearFilter = YEAR_PATTERN.test(settledYear) ? settledYear : "";
  const filtersReady = sourceReady && genreReady && platformReady && yearReady;
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState({ key: "", message: "" });
  const voteMonth = shiftMonth(selectedMonth, 1);
  const queryKey = `${source}:${search}:${genre}:${platform}:${yearFilter}:${voteMonth}`;
  const catalog = useStaleQuery(
    `discover:${queryKey}`,
    async () => {
      if (isDemo)
        return {
          items: await demoDiscover(source, search, genre, platform, yearFilter),
          hasMore: false,
        };
      const params = new URLSearchParams({
        source,
        q: search,
        genre,
        platform,
        year: yearFilter,
        month: voteMonth,
        limit: "24",
        club_id: clubId || "",
      });
      return readDiscoverPage(params, "Não foi possível carregar os jogos.");
    },
    filtersReady,
    { keepPrevious: true, isEmpty: (page) => page.items.length === 0, merge: keepLoadedPages },
  );
  const items = useMemo(() => catalog.data?.items || [], [catalog.data]);
  const entries = useMemo(() => items.map((item) => discoverEntry(item, scale)), [items, scale]);
  const hasMore = !catalog.isPlaceholder && Boolean(catalog.data?.hasMore);

  async function loadMore() {
    if (isDemo || loadingMore || !hasMore) return;
    setLoadingMore(true);
    setLoadMoreError({ key: "", message: "" });
    try {
      const params = new URLSearchParams({
        source,
        q: search,
        genre,
        platform,
        year: yearFilter,
        month: voteMonth,
        limit: "24",
        offset: String(items.length),
        club_id: clubId || "",
      });
      const payload = await readDiscoverPage(
        params,
        "Não foi possível carregar mais jogos.",
      );
      catalog.setData((current) => appendPage(current, payload));
    } catch (error) {
      setLoadMoreError({
        key: queryKey,
        message: userErrorMessage(error, "Não foi possível carregar mais jogos."),
      });
    } finally {
      setLoadingMore(false);
    }
  }



  const activeFilters = [
    genre && { key: "genre", label: genres.find((option) => option.value === genre)?.label || "Gênero", clear: () => setGenre("") },
    platform && {
      key: "platform",
      label: platforms.find((option) => option.value === platform)?.label || "Plataforma",
      clear: () => setPlatform(""),
    },
    year && { key: "year", label: year, clear: () => setYear("") },
  ].filter(Boolean) as Array<{ key: string; label: string; clear: () => void }>;
  const loadMoreMessage = loadMoreError.key === queryKey ? loadMoreError.message : "";

  return (
    <Page width="lg">
      <h1 className="font-display text-large-title text-label max-[899px]:sr-only">Explorar</h1>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <SearchField
            ref={searchInput}
            label="Buscar jogos"
            placeholder="Jogo, gênero ou plataforma"
            value={draftSearch}
            onValueChange={setDraftSearch}
            containerClassName="flex-1"
          />
          <span className="relative">
            <IconButton label="Filtros e exibição" onClick={() => setFiltersOpen(true)} aria-haspopup="dialog">
              <SlidersHorizontal />
            </IconButton>
            <Badge
              tone="accent"
              count={activeFilters.length}
              label={`${activeFilters.length} filtros ativos`}
              className="pointer-events-none absolute -right-1 -top-1"
            />
          </span>
        </div>
        <ChipRow label="Jogos a mostrar" exclusive>
          {sources
            .filter((item) => !localCatalogPreview || item.value !== "rated")
            .map(({ value, label, Icon }) => (
              <Chip key={value} role="radio" selected={sourceReady && source === value} onClick={() => setSource(value)}>
                <Icon aria-hidden />
                {label}
              </Chip>
            ))}
        </ChipRow>
        {activeFilters.length > 0 && (
          <ChipRow label="Filtros ativos">
            {activeFilters.map((filter) => (
              <Chip key={filter.key} selected onClick={filter.clear} aria-label={`Remover filtro ${filter.label}`}>
                {filter.label}
                <X aria-hidden />
              </Chip>
            ))}
          </ChipRow>
        )}
      </div>

      <div className="min-h-[60svh]">
        {catalog.status === "error" && (catalog.isPlaceholder || !catalog.data) ? (
          <EmptyState
            icon={<CloudOff />}
            title="Não foi possível carregar os jogos"
            message={userErrorMessage(catalog.error, "Confira sua conexão e tente de novo.")}
            action={
              <Button variant="tinted" loading={catalog.isRefreshing} onClick={() => void catalog.refresh()}>
                Tentar novamente
              </Button>
            }
          />
        ) : catalog.data === undefined || (catalog.isPlaceholder && !items.length) ? (
          <DelayedSkeleton loading fallback={<GameCollectionSkeleton count={12} />} />
        ) : items.length ? (
          <>
            <GameCollection
              entries={entries}
              className={cn("transition-opacity duration-200", catalog.isPlaceholder && "opacity-50")}
            />
            {loadMoreMessage && (
              <p role="alert" className="tone-negative tone-text mt-6 text-center text-subhead">
                {loadMoreMessage}
              </p>
            )}
            {hasMore && !catalog.isPlaceholder && (
              <Button variant="gray" block className="mt-8" loading={loadingMore} onClick={() => void loadMore()}>
                Carregar mais
              </Button>
            )}
          </>
        ) : (
          <EmptyState
            icon={<Search />}
            title="Nenhum jogo encontrado"
            message={
              activeFilters.length
                ? "Tente remover um filtro ou buscar por outro nome."
                : "Confira o nome ou busque por gênero ou plataforma."
            }
            action={
              activeFilters.length > 0 && (
                <Button
                  variant="tinted"
                  onClick={() => {
                    setGenre("");
                    setPlatform("");
                    setYear("");
                  }}
                >
                  Limpar filtros
                </Button>
              )
            }
          />
        )}
      </div>

      {!isDemo && user && <CatalogPending query={search} onPublished={catalog.refresh} />}

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen} title="Filtros e exibição">
        <div className="space-y-4 pt-1">
          <GameViewSwitch />
          <Select label="Gênero" value={genre} options={genres} onValueChange={setGenre} />
          <Select label="Plataforma" value={platform} options={platforms} onValueChange={setPlatform} />
          <TextField
            label="Ano de lançamento"
            type="number"
            inputMode="numeric"
            min="1970"
            max="2035"
            value={year}
            onChange={(event) => {
              setYearTyped(true);
              setYear(event.target.value);
            }}
            placeholder="Todos"
          />
          <div className="grid grid-cols-2 gap-3 pt-2">
            <Button
              variant="gray"
              disabled={!activeFilters.length}
              onClick={() => {
                setGenre("");
                setPlatform("");
                setYear("");
              }}
            >
              Limpar
            </Button>
            <Button onClick={() => setFiltersOpen(false)}>Ver jogos</Button>
          </div>
        </div>
      </Sheet>
    </Page>
  );
}
