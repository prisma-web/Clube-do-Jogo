"use client";
import { gamePlatformIds } from "@/lib/catalog-taxonomy";
import { useClub } from "@/components/club-provider";
import { CatalogPending } from "@/components/catalog-pending";

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, CloudOff, Flame, Search, SlidersHorizontal, Sparkles, Star, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchProfileWithGames } from "@/lib/data";
import { shiftMonth } from "@/lib/utils";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DiscoverItem, DiscoverSource } from "@/lib/types";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { useApp } from "@/components/app-provider";
import { DiscoverGameCard } from "@/components/discover-game-card";
import { Badge } from "@/components/ui/badge";
import { Button, IconButton } from "@/components/ui/button";
import { Chip, ChipRow } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/form";
import { Page } from "@/components/ui/page";
import { PosterGrid } from "@/components/ui/poster";
import { PosterGridSkeleton } from "@/components/ui/poster-card";
import { SearchField } from "@/components/ui/search-field";
import { Sheet } from "@/components/ui/sheet";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import { TextField } from "@/components/ui/text-field";
import { useQuietOptimistic } from "@/components/ui/optimistic";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePersistentState } from "@/hooks/use-persistent-state";
import {
  readJsonResponse,
  UserFacingError,
  userErrorMessage,
} from "@/lib/user-errors";

const sources: Array<{
  value: DiscoverSource;
  label: string;
  Icon: typeof Flame;
}> = [
  { value: "popular", label: "Populares", Icon: Flame },
  { value: "rated", label: "Melhores notas", Icon: Star },
  { value: "recent", label: "Lançamentos", Icon: Sparkles },
  { value: "anticipated", label: "Anos futuros", Icon: CalendarClock },
];
const localCatalogPreview =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_LOCAL_CATALOG_FULLSTACK === "true";

const genres = [
  ["", "Todos"],
  ["12", "RPG"],
  ["31", "Aventura"],
  ["32", "Indie"],
  ["8", "Plataforma"],
  ["9", "Puzzle"],
  ["15", "Estratégia"],
  ["5", "Tiro"],
];
const platforms = [
  ["", "Todas"],
  ["6", "PC"],
  ["167", "PlayStation 5"],
  ["169", "Xbox Series"],
  ["130", "Nintendo Switch"],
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
              .find(([id]) => id === genre)?.[1]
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

/** Tells the member why discovery failed instead of a parser error or a generic sentence. */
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

interface LibraryIds {
  myGameIds: string[];
  rankingGameIds: string[];
}

/**
 * The catalog only marks which games are already in Meus Jogos or in this month's ranking, so
 * it reads ids, not the whole library with full game rows.
 */
async function fetchLibraryIds(
  supabase: SupabaseClient,
  userId: string,
  voteMonth: string | null,
): Promise<LibraryIds> {
  const [backlog, votes] = await Promise.all([
    supabase.from("backlogs").select("game_id").eq("user_id", userId),
    voteMonth
      ? supabase.from("votes").select("game_id").eq("vote_month", voteMonth)
      : Promise.resolve({ data: [] as Array<{ game_id: string }>, error: null }),
  ]);
  if (backlog.error) throw backlog.error;
  if (votes.error) throw votes.error;
  return {
    myGameIds: (backlog.data || []).map((row) => row.game_id as string),
    rankingGameIds: Array.from(
      new Set((votes.data || []).map((row) => row.game_id as string)),
    ),
  };
}

const YEAR_PATTERN = /^\d{4}$/;

function appendPage(current: DiscoverPage | undefined, page: DiscoverPage): DiscoverPage {
  const items = current?.items || [];
  const known = new Set(items.map((item) => item.game.id));
  return { items: [...items, ...page.items.filter((item) => !known.has(item.game.id))], hasMore: page.hasMore };
}

/** A refreshed first page keeps the rows loaded after it. */
function keepLoadedPages(fresh: DiscoverPage, current: DiscoverPage | undefined): DiscoverPage {
  if (!current || current.items.length <= fresh.items.length) return fresh;
  return appendPage(fresh, { items: current.items.slice(fresh.items.length), hasMore: current.hasMore });
}

export default function AllGamesPage() {
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const {
    user,
    isDemo,
    selectedMonth,
    activeCycle,
    isHistorical,
  } = useApp();
  const toast = useToast();
  const optimistic = useQuietOptimistic();
  const [filtersOpen, setFiltersOpen] = useState(false);
  // "Jogaria no ranking" writes a vote: only while this club's cycle is open.
  const canVote = Boolean(clubId && activeCycle) && !isHistorical;
  const [savedSource, setSource] = usePersistentState<DiscoverSource>(
    "discover:source:v2",
    "popular",
  );
  const source =
    localCatalogPreview && savedSource === "rated" ? "popular" : savedSource;
  // The search lives in the URL (?q=), so Back from a game returns to the same results.
  const urlSearch = useUrlParams().get("q") || "";
  const [typedSearch, setDraftSearch] = useState<string | null>(null);
  const draftSearch = typedSearch ?? urlSearch;
  const search = useDebouncedValue(draftSearch.trim(), 350);
  useEffect(() => {
    if (typedSearch !== null) replaceUrlParams({ q: search || null });
  }, [search, typedSearch]);
  const [genre, setGenre] = usePersistentState("discover:genre", "");
  const [platform, setPlatform] = usePersistentState("discover:platform", "");
  const [year, setYear] = usePersistentState("discover:year", "");
  // One request per finished year, not per keystroke ("2", "20", "202"…).
  const debouncedYear = useDebouncedValue(year.trim(), 450);
  const yearFilter = YEAR_PATTERN.test(debouncedYear) ? debouncedYear : "";
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState({ key: "", message: "" });
  const [localLibrary, setLocalLibrary] = useState<string[]>([]);
  const [localRanking, setLocalRanking] = useState<string[]>([]);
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
    true,
    // Trocar de filtro ou de busca mantém a grade anterior na tela até a nova chegar (sem skeleton).
    // Pages loaded with "Mostrar mais" stay in the cache (and survive a refresh of the first page),
    // so Back from a game finds the same grid and the scroll lands on the same card.
    { keepPrevious: true, isEmpty: (page) => page.items.length === 0, merge: keepLoadedPages },
  );
  const library = useStaleQuery<LibraryIds>(
    `discover-library-ids:${user?.id}:${voteMonth}`,
    () =>
      isDemo
        ? fetchProfileWithGames(supabase, user!.id, true).then((demo) => ({
            myGameIds: demo.library
              .filter((item) => item.inBacklog)
              .map((item) => item.game.id),
            rankingGameIds: demo.rankingGameIds,
          }))
        : fetchLibraryIds(supabase, user!.id, clubId ? voteMonth : null),
    Boolean(user),
  );
  const items = catalog.data?.items || [];
  const hasMore = !catalog.isPlaceholder && Boolean(catalog.data?.hasMore);
  const myGameIds = new Set([
    ...(library.data?.myGameIds || []),
    ...localLibrary,
  ]);
  const rankingIds = new Set([
    ...(library.data?.rankingGameIds || []),
    ...localRanking,
  ]);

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


  async function addToMyGames(item: DiscoverItem) {
    if (myGameIds.has(item.game.id)) return;
    const id = item.game.id;
    const apply = () => setLocalLibrary((current) => [...current, id]);
    const rollback = () => setLocalLibrary((current) => current.filter((value) => value !== id));
    const saved =
      isDemo
        ? (apply(), true)
        : await optimistic(apply, rollback, () =>
            supabase
              .from("backlogs")
              .upsert({ user_id: user!.id, game_id: id }, { onConflict: "user_id,game_id" }),
          );
    if (!saved) return;
    toast.show({
      message: "Adicionado a Meus Jogos",
      undo: () => {
        if (isDemo) return rollback();
        void optimistic(rollback, apply, () =>
          supabase.from("backlogs").delete().eq("user_id", user!.id).eq("game_id", id),
        ).then((undone) => {
          if (undone) void library.refresh();
        });
      },
    });
  }

  async function addToRanking(item: DiscoverItem) {
    if (rankingIds.has(item.game.id) || !canVote) return;
    const id = item.game.id;
    const apply = () => setLocalRanking((current) => [...current, id]);
    const rollback = () => setLocalRanking((current) => current.filter((value) => value !== id));
    const saved =
      isDemo
        ? (apply(), true)
        : await optimistic(apply, rollback, () =>
            supabase.from("votes").upsert(
              { user_id: user!.id, game_id: id, vote_month: voteMonth, choice: "would_play" },
              { onConflict: "user_id,game_id,vote_month" },
            ),
          );
    if (!saved) return;
    toast.show({
      message: "Voto “Jogaria” registrado no ranking",
      undo: () => {
        if (isDemo) return rollback();
        void optimistic(rollback, apply, () =>
          supabase
            .from("votes")
            .delete()
            .eq("user_id", user!.id)
            .eq("game_id", id)
            .eq("vote_month", voteMonth),
        ).then((undone) => {
          if (undone) void library.refresh();
        });
      },
    });
  }

  const activeFilters = [
    genre && { key: "genre", label: genres.find(([value]) => value === genre)?.[1] || "Gênero", clear: () => setGenre("") },
    platform && {
      key: "platform",
      label: platforms.find(([value]) => value === platform)?.[1] || "Plataforma",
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
            label="Buscar jogos"
            placeholder="Buscar jogos, gêneros ou plataformas"
            value={draftSearch}
            onValueChange={setDraftSearch}
            containerClassName="flex-1"
          />
          <span className="relative">
            <IconButton label="Filtros" onClick={() => setFiltersOpen(true)} aria-haspopup="dialog">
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
        <ChipRow label="Ordenar por" exclusive>
          {sources
            .filter((item) => !localCatalogPreview || item.value !== "rated")
            .map(({ value, label, Icon }) => (
              <Chip key={value} role="radio" selected={source === value} onClick={() => setSource(value)}>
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

      <div className="min-h-[60dvh]">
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
          // Sem resposta ainda (ou só o "vazio" da busca anterior): carregando, nunca "nenhum jogo".
          <DelayedSkeleton
            loading
            fallback={
              <PosterGrid>
                <PosterGridSkeleton />
              </PosterGrid>
            }
          />
        ) : items.length ? (
          <>
            <PosterGrid className={cn("transition-opacity duration-200", catalog.isPlaceholder && "opacity-50")}>
              {items.map((item) => (
                <DiscoverGameCard
                  key={item.game.id}
                  item={item}
                  inMyGames={myGameIds.has(item.game.id)}
                  inRanking={rankingIds.has(item.game.id)}
                  canVote={canVote}
                  onAddToMyGames={() => void addToMyGames(item)}
                  onAddToRanking={() => void addToRanking(item)}
                />
              ))}
            </PosterGrid>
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

      {!isDemo && <CatalogPending query={search} onPublished={catalog.refresh} />}

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen} title="Filtros">
        <div className="space-y-4 pt-1">
          <Select label="Gênero" value={genre} onChange={(event) => setGenre(event.target.value)}>
            {genres.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select label="Plataforma" value={platform} onChange={(event) => setPlatform(event.target.value)}>
            {platforms.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <TextField
            label="Ano de lançamento"
            type="number"
            inputMode="numeric"
            min="1970"
            max="2035"
            value={year}
            onChange={(event) => setYear(event.target.value)}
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
