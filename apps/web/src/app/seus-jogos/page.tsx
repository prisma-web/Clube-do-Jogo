"use client";
import { gamePlatformIds } from "@/lib/catalog-taxonomy";
import { useClub } from "@/components/club-provider";

import { useMemo, useRef, useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  Circle,
  Filter,
  Flag,
  Gamepad2,
  Heart,
  Library,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchProfileWithGames } from "@/lib/data";
import {
  ProgressChangedError,
  saveProgressTransition,
  transitionProgress,
} from "@/lib/progress";
import { readJsonResponse, userErrorMessage } from "@/lib/user-errors";
import type {
  Game,
  LibraryGame,
  ProfileWithGames,
  ProgressStatus,
  UserPlatform,
} from "@/lib/types";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "@/components/app-provider";
import { GameListCard } from "@/components/game-list-card";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ProgressConfirmationDialog } from "@/components/progress-confirmation-dialog";
import { useUrlDialog } from "@/hooks/use-url-state";
import { usePersistentState } from "@/hooks/use-persistent-state";

type QuickFilter = "all" | "started" | "finished" | "not_started" | "favorites";
type SortMode =
  | "updated_desc"
  | "updated_asc"
  | "title_asc"
  | "title_desc"
  | "duration_asc"
  | "duration_desc"
  | "rating_desc"
  | "rating_asc";

const sortOptions: Array<[SortMode, string]> = [
  ["updated_desc", "Atualizados recentemente"],
  ["updated_asc", "Atualizados há mais tempo"],
  ["title_asc", "Título: A–Z"],
  ["title_desc", "Título: Z–A"],
  ["duration_asc", "Menor duração"],
  ["duration_desc", "Maior duração"],
  ["rating_desc", "Maior nota"],
  ["rating_asc", "Menor nota"],
];

const quickFilters: Array<{
  value: QuickFilter;
  label: string;
  Icon: typeof Library;
}> = [
  { value: "all", label: "Todos", Icon: Library },
  { value: "started", label: "Comecei", Icon: Gamepad2 },
  { value: "finished", label: "Finalizados", Icon: Flag },
  { value: "not_started", label: "Não iniciados", Icon: Circle },
  { value: "favorites", label: "Favoritos", Icon: Heart },
];

const statusLabel: Record<ProgressStatus, string> = {
  not_started: "Não iniciado",
  started: "Comecei",
  finished: "Finalizado",
};

function rebuild(
  data: ProfileWithGames,
  library: LibraryGame[],
): ProfileWithGames {
  return {
    ...data,
    library,
    backlog: library.filter((item) => item.inBacklog).map((item) => item.game),
    completed: library
      .filter((item) => item.progress?.status === "finished")
      .map((item) => item.game),
    favorites: library.filter((item) => item.favorite).map((item) => item.game),
  };
}

function YourGamesPanel() {
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { user, isDemo, runOptimistic } = useApp();
  const query = useStaleQuery(
    `profile-games:${user?.id}`,
    () => fetchProfileWithGames(supabase, user!.id, isDemo),
    Boolean(user),
    { staleTime: 120_000 },
  );
  const data = query.data;
  const [listParent] = useAutoAnimate<HTMLDivElement>({
    duration: 160,
    easing: "cubic-bezier(.22, 1, .36, 1)",
  });
  const [quickFilter, setQuickFilter] = usePersistentState<QuickFilter>(
    "library:quick-filter",
    "all",
  );
  const [textFilter, setTextFilter] = useState("");
  const [sortMode, setSortMode] = usePersistentState<SortMode>(
    "library:sort:v2",
    "updated_desc",
  );
  const [playableOnly, setPlayableOnly] = usePersistentState(
    "library:playable",
    false,
  );
  const [shortOnly, setShortOnly] = usePersistentState("library:short", false);
  const [ratedOnly, setRatedOnly] = usePersistentState("library:rated", false);
  const [grouped, setGrouped] = usePersistentState("library:grouped", false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Game[]>([]);
  const [searchError, setSearchError] = useState("");
  const [searchedTerm, setSearchedTerm] = useState("");
  const searchRequest = useRef(0);
  const [platformQuery, setPlatformQuery] = useState("");
  const [platformSearching, setPlatformSearching] = useState(false);
  const [platformResults, setPlatformResults] = useState<UserPlatform[]>([]);
  const [platformError, setPlatformError] = useState("");
  const [platformSearchedTerm, setPlatformSearchedTerm] = useState("");
  const platformRequest = useRef(0);
  const [progressTarget, setProgressTarget] = useState<{
    item: LibraryGame;
    status: ProgressStatus;
  } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<LibraryGame | null>(null);
  const addDialog = useUrlDialog("add-my-game");
  const filterDialog = useUrlDialog("library-filters");
  const platformsDialog = useUrlDialog("library-platforms");

  const ownedPlatformIds = useMemo(
    () =>
      new Set(
        (data?.platforms || []).map((platform) => platform.igdb_platform_id),
      ),
    [data?.platforms],
  );
  const visible = useMemo(() => {
    const normalized = textFilter.trim().toLocaleLowerCase("pt-BR");
    const matches = (data?.library || []).filter((item) => {
      const status = item.progress?.status || "not_started";
      if (
        quickFilter === "favorites"
          ? !item.favorite
          : quickFilter !== "all" && status !== quickFilter
      )
        return false;
      if (
        normalized &&
        !item.game.title.toLocaleLowerCase("pt-BR").includes(normalized)
      )
        return false;
      if (
        playableOnly &&
        !gamePlatformIds(item.game).some((id) => ownedPlatformIds.has(id))
      )
        return false;
      if (
        shortOnly &&
        (item.game.duration_hours == null || item.game.duration_hours > 12)
      )
        return false;
      if (ratedOnly && item.game.average_rating == null) return false;
      return true;
    });
    return matches.sort((a, b) => {
      if (sortMode === "title_asc")
        return a.game.title.localeCompare(b.game.title, "pt-BR");
      if (sortMode === "title_desc")
        return b.game.title.localeCompare(a.game.title, "pt-BR");
      if (sortMode === "duration_asc")
        return (
          (a.game.duration_hours ?? Infinity) -
          (b.game.duration_hours ?? Infinity)
        );
      if (sortMode === "duration_desc")
        return (
          (b.game.duration_hours ?? -Infinity) -
          (a.game.duration_hours ?? -Infinity)
        );
      if (sortMode === "rating_desc")
        return (
          Number(b.game.average_rating ?? -Infinity) -
          Number(a.game.average_rating ?? -Infinity)
        );
      if (sortMode === "rating_asc")
        return (
          Number(a.game.average_rating ?? Infinity) -
          Number(b.game.average_rating ?? Infinity)
        );
      if (sortMode === "updated_asc")
        return (a.updatedAt || "").localeCompare(b.updatedAt || "");
      return (b.updatedAt || "").localeCompare(a.updatedAt || "");
    });
  }, [
    data?.library,
    ownedPlatformIds,
    playableOnly,
    quickFilter,
    ratedOnly,
    shortOnly,
    sortMode,
    textFilter,
  ]);

  const groups = grouped
    ? (["started", "not_started", "finished"] as ProgressStatus[])
        .map((status) => ({
          status,
          items: visible.filter(
            (item) => (item.progress?.status || "not_started") === status,
          ),
        }))
        .filter((group) => group.items.length)
    : [{ status: null, items: visible }];

  // Each optimistic change touches one row (or console); undoing it restores only that entry,
  // so a failure never reverts another change that succeeded meanwhile.
  function setRow(gameId: string, row: LibraryGame | null) {
    query.setData((current) => {
      if (!current) return current as unknown as ProfileWithGames;
      const exists = current.library.some((item) => item.game.id === gameId);
      const library = !row
        ? current.library.filter((item) => item.game.id !== gameId)
        : exists
          ? current.library.map((item) => (item.game.id === gameId ? row : item))
          : [row, ...current.library];
      return rebuild(current, library);
    });
  }

  function setPlatforms(change: (platforms: UserPlatform[]) => UserPlatform[]) {
    query.setData((current) =>
      current
        ? { ...current, platforms: change(current.platforms) }
        : (current as unknown as ProfileWithGames),
    );
  }

  async function addToMyGames(game: Game) {
    if (
      !data ||
      data.library.some((item) => item.game.id === game.id && item.inBacklog)
    )
      return;
    const existing = data.library.find((item) => item.game.id === game.id);
    const entry: LibraryGame = existing
      ? { ...existing, inBacklog: true, updatedAt: new Date().toISOString() }
      : {
          game,
          inBacklog: true,
          favorite: false,
          progress: null,
          addedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
    if (isDemo) setRow(game.id, entry);
    else
      await runOptimistic(
        "Adicionando a Meus Jogos…",
        () => setRow(game.id, entry),
        () => setRow(game.id, existing ?? null),
        () =>
          supabase
            .from("backlogs")
            .upsert(
              { user_id: user!.id, game_id: game.id },
              { onConflict: "user_id,game_id" },
            ),
      );
  }

  async function removeFromMyGames(item: LibraryGame) {
    if (!data) return;
    const changed = {
      ...item,
      inBacklog: false,
      updatedAt: new Date().toISOString(),
    };
    const next = item.favorite || item.progress ? changed : null;
    setRemoveTarget(null);
    if (isDemo) setRow(item.game.id, next);
    else
      await runOptimistic(
        "Removendo de Meus Jogos…",
        () => setRow(item.game.id, next),
        () => setRow(item.game.id, item),
        () =>
          supabase
            .from("backlogs")
            .delete()
            .eq("user_id", user!.id)
            .eq("game_id", item.game.id),
      );
  }

  async function toggleFavorite(item: LibraryGame) {
    if (!data) return;
    const favorite = !item.favorite;
    const next = { ...item, favorite, updatedAt: new Date().toISOString() };
    if (isDemo) setRow(item.game.id, next);
    else
      await runOptimistic(
        favorite ? "Adicionando aos favoritos…" : "Removendo dos favoritos…",
        () => setRow(item.game.id, next),
        () => setRow(item.game.id, item),
        () =>
          favorite
            ? supabase
                .from("favorite_games")
                .upsert(
                  { user_id: user!.id, game_id: item.game.id },
                  { onConflict: "user_id,game_id" },
                )
            : supabase
                .from("favorite_games")
                .delete()
                .eq("user_id", user!.id)
                .eq("game_id", item.game.id),
      );
  }

  async function applyProgress() {
    if (!data || !progressTarget) return;
    const { item, status } = progressTarget;
    const now = new Date().toISOString();
    const progress = transitionProgress(item.progress, status, now);
    const next = { ...item, progress, updatedAt: now };
    let changedElsewhere = false;
    setProgressTarget(null);
    if (isDemo) setRow(item.game.id, next);
    else
      await runOptimistic(
        "Atualizando progresso…",
        () => setRow(item.game.id, next),
        () => setRow(item.game.id, item),
        () =>
          saveProgressTransition(supabase, {
            userId: user!.id,
            gameId: item.game.id,
            previous: item.progress,
            next: progress,
            now,
          }).catch((error) => {
            changedElsewhere = error instanceof ProgressChangedError;
            throw error;
          }),
      );
    // After the rollback (a refresh started before it would be discarded as stale).
    if (changedElsewhere) void query.refresh();
  }

  async function searchGames(event: React.FormEvent) {
    event.preventDefault();
    const term = searchQuery.trim();
    if (!term || searching) return;
    const request = ++searchRequest.current;
    setSearching(true);
    setSearchError("");
    try {
      const found = isDemo
        ? (await import("@/lib/demo-data")).demoGames.filter((game) =>
            game.title
              .toLocaleLowerCase("pt-BR")
              .includes(term.toLocaleLowerCase("pt-BR")),
          )
        : await readJsonResponse<Game[]>(
            fetch(`/api/search?q=${encodeURIComponent(term)}`),
            "Não foi possível buscar jogos agora. Tente novamente.",
          );
      if (request !== searchRequest.current) return;
      setResults(Array.isArray(found) ? found : []);
      setSearchedTerm(term);
    } catch (value) {
      if (request !== searchRequest.current) return;
      setResults([]);
      setSearchError(
        userErrorMessage(value, "Não foi possível buscar jogos agora."),
      );
    } finally {
      if (request === searchRequest.current) setSearching(false);
    }
  }

  async function searchPlatforms(event: React.FormEvent) {
    event.preventDefault();
    const term = platformQuery.trim();
    if (!term || platformSearching) return;
    const request = ++platformRequest.current;
    setPlatformSearching(true);
    setPlatformError("");
    try {
      let found: UserPlatform[];
      if (isDemo) {
        const available: UserPlatform[] = [
          {
            igdb_platform_id: 130,
            name: "Nintendo Switch",
            abbreviation: "Switch",
          },
          {
            igdb_platform_id: 6,
            name: "PC (Microsoft Windows)",
            abbreviation: "PC",
          },
          { igdb_platform_id: 167, name: "PlayStation 5", abbreviation: "PS5" },
          {
            igdb_platform_id: 169,
            name: "Xbox Series X|S",
            abbreviation: "Xbox",
          },
        ];
        const normalized = term.toLocaleLowerCase("pt-BR");
        found = available.filter((platform) =>
          platform.name.toLocaleLowerCase("pt-BR").includes(normalized),
        );
      } else
        found = await readJsonResponse<UserPlatform[]>(
          fetch(`/api/platforms/search?q=${encodeURIComponent(term)}`),
          "Não foi possível buscar consoles agora. Tente novamente.",
        );
      if (request !== platformRequest.current) return;
      setPlatformResults(Array.isArray(found) ? found : []);
      setPlatformSearchedTerm(term);
    } catch (value) {
      if (request !== platformRequest.current) return;
      setPlatformResults([]);
      setPlatformError(
        userErrorMessage(value, "Não foi possível buscar consoles agora."),
      );
    } finally {
      if (request === platformRequest.current) setPlatformSearching(false);
    }
  }

  async function addPlatform(platform: UserPlatform) {
    if (
      !data ||
      data.platforms.some(
        (item) => item.igdb_platform_id === platform.igdb_platform_id,
      )
    )
      return;
    const add = () =>
      setPlatforms((platforms) =>
        [
          ...platforms.filter(
            (item) => item.igdb_platform_id !== platform.igdb_platform_id,
          ),
          platform,
        ].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      );
    const undo = () =>
      setPlatforms((platforms) =>
        platforms.filter(
          (item) => item.igdb_platform_id !== platform.igdb_platform_id,
        ),
      );
    if (isDemo) add();
    else
      await runOptimistic(
        "Adicionando console…",
        add,
        undo,
        () =>
          supabase.from("user_platforms").upsert(
            {
              user_id: user!.id,
              igdb_platform_id: platform.igdb_platform_id,
              name: platform.name,
              abbreviation: platform.abbreviation ?? null,
              logo_url: platform.logo_url ?? null,
            },
            { onConflict: "user_id,igdb_platform_id" },
          ),
      );
  }

  async function removePlatform(platform: UserPlatform) {
    if (!data) return;
    const remove = () =>
      setPlatforms((platforms) =>
        platforms.filter(
          (item) => item.igdb_platform_id !== platform.igdb_platform_id,
        ),
      );
    const undo = () =>
      setPlatforms((platforms) =>
        [
          ...platforms.filter(
            (item) => item.igdb_platform_id !== platform.igdb_platform_id,
          ),
          platform,
        ].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      );
    if (isDemo) remove();
    else
      await runOptimistic(
        "Removendo console…",
        remove,
        undo,
        () =>
          supabase
            .from("user_platforms")
            .delete()
            .eq("user_id", user!.id)
            .eq("igdb_platform_id", platform.igdb_platform_id),
      );
  }

  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
          Meus Jogos
        </h1>
        <div className="flex gap-2">
          <Dialog
            open={platformsDialog.open}
            onOpenChange={(open) =>
              open ? platformsDialog.show() : platformsDialog.close()
            }
          >
            <DialogTrigger asChild>
              <button
                aria-label="Gerenciar consoles"
                className="grid size-10 place-items-center rounded-xl border border-white/8 bg-white/[.035]"
              >
                <Gamepad2 className="size-4" />
              </button>
            </DialogTrigger>
            <DialogContent title="Meus consoles">
              <form
                onSubmit={searchPlatforms}
                className="flex gap-2 border-b border-white/8 p-4"
              >
                <input
                  value={platformQuery}
                  onChange={(event) => setPlatformQuery(event.target.value)}
                  placeholder="Buscar console"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/25 px-3 text-sm outline-none"
                />
                <button
                  disabled={platformSearching || !platformQuery.trim()}
                  className="h-11 rounded-xl bg-violet-600 px-4 text-xs font-bold disabled:opacity-50"
                >
                  Buscar
                </button>
              </form>
              <div className="max-h-[58dvh] space-y-2 overflow-y-auto p-4">
                {data?.platforms.map((platform) => (
                  <div
                    key={platform.igdb_platform_id}
                    className="flex items-center gap-3 rounded-xl bg-white/[.035] p-3"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm font-bold">
                      {platform.name}
                    </span>
                    <button
                      onClick={() => void removePlatform(platform)}
                      aria-label={`Remover ${platform.name}`}
                      className="grid size-8 place-items-center text-red-300"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ))}
                {platformSearching ? (
                  <Skeleton className="h-16 w-full" />
                ) : platformError ? (
                  <p className="text-sm text-red-300">{platformError}</p>
                ) : platformSearchedTerm && !platformResults.length ? (
                  <p className="text-sm text-zinc-500">
                    Nenhum console encontrado para “{platformSearchedTerm}”.
                  </p>
                ) : (
                  platformResults.map((platform) => (
                    <button
                      key={platform.igdb_platform_id}
                      disabled={
                        !data ||
                        data.platforms.some(
                          (item) =>
                            item.igdb_platform_id === platform.igdb_platform_id,
                        )
                      }
                      onClick={() => void addPlatform(platform)}
                      className="flex w-full items-center justify-between rounded-xl bg-white/[.035] p-3 text-left text-sm font-bold disabled:text-emerald-400"
                    >
                      <span className="truncate">{platform.name}</span>
                      <Plus className="size-4" />
                    </button>
                  ))
                )}
              </div>
            </DialogContent>
          </Dialog>
          <Dialog
            open={addDialog.open}
            onOpenChange={(open) =>
              open ? addDialog.show() : addDialog.close()
            }
          >
            <DialogTrigger asChild>
              <button className="inline-flex h-10 items-center gap-2 rounded-xl bg-violet-600 px-4 text-xs font-extrabold">
                <Plus className="size-4" />
                Adicionar
              </button>
            </DialogTrigger>
            <DialogContent title="Adicionar a Meus Jogos">
              <form
                onSubmit={searchGames}
                className="flex gap-2 border-b border-white/8 p-4"
              >
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Nome do jogo"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/25 px-3 text-sm outline-none"
                />
                <button
                  disabled={searching || !searchQuery.trim()}
                  className="h-11 rounded-xl bg-violet-600 px-4 text-xs font-bold disabled:opacity-50"
                >
                  Buscar
                </button>
              </form>
              <div className="max-h-[60dvh] space-y-2 overflow-y-auto p-4">
                {!data && (
                  <p className="text-xs text-zinc-500">
                    {query.error
                      ? "Sua biblioteca não carregou. Feche esta janela e tente novamente."
                      : "Carregando sua biblioteca…"}
                  </p>
                )}
                {searching ? (
                  <ListSkeleton count={3} />
                ) : searchError ? (
                  <p className="text-sm text-red-300">{searchError}</p>
                ) : searchedTerm && !results.length ? (
                  <p className="text-sm text-zinc-500">
                    Nenhum jogo encontrado para “{searchedTerm}”.
                  </p>
                ) : (
                  results.map((game) => {
                    const added = data?.library.some(
                      (item) => item.game.id === game.id && item.inBacklog,
                    );
                    return (
                      <GameListCard
                        key={game.id}
                        game={game}
                        action={
                          <button
                            disabled={added || !data}
                            onClick={() => void addToMyGames(game)}
                            className="rounded-lg bg-violet-500/15 px-3 py-2 text-[10px] font-bold text-violet-300 disabled:text-emerald-300"
                          >
                            {added ? "Adicionado" : "Adicionar"}
                          </button>
                        }
                      />
                    );
                  })
                )}
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <label className="relative block">
        <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-600" />
        <input
          value={textFilter}
          onChange={(event) => setTextFilter(event.target.value)}
          placeholder="Buscar nos seus jogos"
          className="h-12 w-full rounded-2xl border border-white/8 bg-white/[.035] pl-10 pr-4 text-sm outline-none focus:border-violet-500"
        />
      </label>
      <div className="-mx-4 mt-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-8 sm:px-8 [&::-webkit-scrollbar]:hidden">
        <div className="flex w-max gap-2">
          {quickFilters.map(({ value, label, Icon }) => (
            <button
              key={value}
              onClick={() => setQuickFilter(value)}
              data-selected={quickFilter === value}
              className="library-filter-chip inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold"
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="my-4 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-zinc-500">
          {visible.length} {visible.length === 1 ? "jogo" : "jogos"}
        </span>
        <div className="flex gap-2">
          <Dialog
            open={filterDialog.open}
            onOpenChange={(open) =>
              open ? filterDialog.show() : filterDialog.close()
            }
          >
            <DialogTrigger asChild>
              <button className="inline-flex h-9 items-center gap-2 rounded-xl border border-white/8 bg-white/[.035] px-3 text-[10px] font-bold">
                <Filter className="size-3.5" />
                Filtros
              </button>
            </DialogTrigger>
            <DialogContent title="Filtros">
              <div className="space-y-2 p-4">
                {[
                  [playableOnly, setPlayableOnly, "Nos meus consoles"],
                  [shortOnly, setShortOnly, "Até 12 horas"],
                  [ratedOnly, setRatedOnly, "Com nota"],
                  [grouped, setGrouped, "Agrupar por status"],
                ].map(([checked, setter, label]) => (
                  <label
                    key={label as string}
                    className="flex items-center justify-between rounded-xl bg-white/[.035] px-3 py-3 text-sm font-bold"
                  >
                    <span>{label as string}</span>
                    <input
                      type="checkbox"
                      checked={checked as boolean}
                      onChange={(event) =>
                        (setter as (value: boolean) => void)(
                          event.target.checked,
                        )
                      }
                      className="size-4 accent-violet-500"
                    />
                  </label>
                ))}
              </div>
            </DialogContent>
          </Dialog>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger className="inline-flex h-9 items-center gap-2 rounded-xl border border-white/8 bg-white/[.035] px-3 text-[10px] font-bold">
              <ArrowUpDown className="size-3.5" />
              Ordenar
              <ChevronDown className="size-3" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                className="app-popup animated-popup z-[100] max-h-[min(26rem,70dvh)] min-w-56 overflow-y-auto rounded-xl border border-white/10 bg-zinc-900 p-1.5 shadow-2xl"
              >
                {sortOptions.map(([value, label]) => (
                  <DropdownMenu.Item
                    key={value}
                    onSelect={() => setSortMode(value)}
                    className="flex items-center justify-between gap-4 rounded-lg px-3 py-2.5 text-xs font-bold outline-none data-[highlighted]:bg-white/8"
                  >
                    {label}
                    {sortMode === value && (
                      <Check className="size-3.5 shrink-0" />
                    )}
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      {query.isInitialLoading ? (
        <ListSkeleton count={6} />
      ) : query.error && !data ? (
        <div className="grid min-h-60 place-items-center rounded-3xl border border-dashed border-red-400/15 p-8 text-center">
          <div>
            <p className="text-sm font-bold text-zinc-300">
              Não foi possível carregar seus jogos.
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {userErrorMessage(
                query.error,
                "Sua biblioteca continua salva. Tente novamente.",
              )}
            </p>
            <button
              type="button"
              onClick={() => void query.refresh()}
              disabled={query.isRefreshing}
              className="mt-4 rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-zinc-200 transition hover:bg-white/15 disabled:opacity-50"
            >
              {query.isRefreshing ? "Tentando…" : "Tentar novamente"}
            </button>
          </div>
        </div>
      ) : visible.length ? (
        <div ref={listParent} className="space-y-5">
          {groups.map((group) => (
            <section key={group.status || "all"}>
              {group.status && (
                <h2 className="mb-2 text-[10px] font-black uppercase tracking-[.16em] text-zinc-500">
                  {statusLabel[group.status]}
                </h2>
              )}
              <div className="space-y-2.5">
                {group.items.map((item) => {
                  const status = item.progress?.status || "not_started";
                  return (
                    <GameListCard
                      key={item.game.id}
                      game={item.game}
                      action={
                        <>
                          <span
                            className={`library-status library-status-${status} mr-auto inline-flex items-center gap-1 text-[10px] font-bold`}
                          >
                            {statusLabel[status]}
                          </span>
                          {item.favorite && (
                            <Heart className="size-3.5 fill-current text-pink-400" />
                          )}
                          <DropdownMenu.Root>
                            <DropdownMenu.Trigger
                              aria-label={`Opções de ${item.game.title}`}
                              className="grid size-8 place-items-center rounded-lg bg-white/[.04] text-zinc-400"
                            >
                              <MoreHorizontal className="size-4" />
                            </DropdownMenu.Trigger>
                            <DropdownMenu.Portal>
                              <DropdownMenu.Content
                                align="end"
                                sideOffset={6}
                                className="app-popup animated-popup z-[100] min-w-52 rounded-xl border border-white/10 bg-zinc-900 p-1.5 shadow-2xl outline-none"
                              >
                                <DropdownMenu.Item
                                  onSelect={() => void toggleFavorite(item)}
                                  className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-bold outline-none data-[highlighted]:bg-white/8"
                                >
                                  <Heart
                                    className={`size-3.5 ${item.favorite ? "fill-current text-pink-400" : ""}`}
                                  />
                                  {item.favorite
                                    ? "Remover dos favoritos"
                                    : "Adicionar aos favoritos"}
                                </DropdownMenu.Item>
                                <DropdownMenu.Separator className="my-1 h-px bg-white/8" />
                                {(
                                  [
                                    "started",
                                    "finished",
                                    "not_started",
                                  ] as ProgressStatus[]
                                ).map((nextStatus) => (
                                  <DropdownMenu.Item
                                    key={nextStatus}
                                    disabled={status === nextStatus}
                                    onSelect={() =>
                                      setProgressTarget({
                                        item,
                                        status: nextStatus,
                                      })
                                    }
                                    className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-bold outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-white/8"
                                  >
                                    {statusLabel[nextStatus]}
                                  </DropdownMenu.Item>
                                ))}
                                {item.inBacklog && (
                                  <>
                                    <DropdownMenu.Separator className="my-1 h-px bg-white/8" />
                                    <DropdownMenu.Item
                                      onSelect={() => setRemoveTarget(item)}
                                      className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-bold text-red-300 outline-none data-[highlighted]:bg-red-500/10"
                                    >
                                      <Trash2 className="size-3.5" />
                                      Remover de Meus Jogos
                                    </DropdownMenu.Item>
                                  </>
                                )}
                              </DropdownMenu.Content>
                            </DropdownMenu.Portal>
                          </DropdownMenu.Root>
                        </>
                      }
                    />
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid min-h-60 place-items-center rounded-3xl border border-dashed border-white/10 text-center">
          <div>
            <SlidersHorizontal className="mx-auto size-8 text-zinc-700" />
            <h2 className="mt-3 text-sm font-bold">Nenhum jogo encontrado</h2>
          </div>
        </div>
      )}

      <ProgressConfirmationDialog
        open={Boolean(progressTarget)}
        onOpenChange={(open) => {
          if (!open) setProgressTarget(null);
        }}
        game={progressTarget?.item.game || null}
        currentStatus={progressTarget?.item.progress?.status || "not_started"}
        targetStatus={progressTarget?.status || "not_started"}
        onConfirm={() => void applyProgress()}
      />
      <Dialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <DialogContent title="Remover de Meus Jogos" className="max-w-sm">
          <div className="p-4 text-sm text-zinc-400">
            {removeTarget?.game.title}
          </div>
          <div className="flex gap-2 p-4 pt-0">
            <DialogClose className="h-10 flex-1 rounded-xl bg-white/5 text-xs font-bold">
              Cancelar
            </DialogClose>
            <DialogClose
              onClick={() =>
                removeTarget && void removeFromMyGames(removeTarget)
              }
              className="h-10 flex-1 rounded-xl bg-red-600 text-xs font-bold text-white"
            >
              Remover
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function YourGamesPage() {
  return <YourGamesPanel />;
}
