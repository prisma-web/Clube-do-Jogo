"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpDown, BookOpen, Check, Heart, LayoutList, NotebookPen, Plus } from "lucide-react";
import { FAVORITE_SLOTS, GAME_STATUSES, GAME_STATUS_LABELS, isGameStatus, type GameStatus } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useUrlTab } from "@/hooks/use-url-state";
import { Button, IconButton } from "@/components/ui/button";
import { Chip, ChipRow } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { SectionHeader } from "@/components/ui/page";
import { Poster, PosterGrid } from "@/components/ui/poster";
import { PosterCard, PosterGridSkeleton } from "@/components/ui/poster-card";
import { QueryState } from "@/components/ui/query-state";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  diaryErrorMessage,
  diaryKeys,
  fetchDiaryPage,
  fetchShelves,
  groupByMonth,
  listPath,
  shelvesByStatus,
  type DiaryEntry,
  type DiaryGame,
  type ShelfEntry,
} from "@/lib/diary";
import { cn } from "@/lib/utils";
import { FavoritesEditor, useFavorites } from "./favorites-editor";
import { GamePicker } from "./game-picker";
import { GameStatusMenu, statusIcons } from "./game-status-menu";
import { ListCard, ListCardSkeleton, ListEditorSheet, ListGrid, useLists } from "./lists";
import { LogDetailSheet } from "./log-detail-sheet";
import { LogGameSheet } from "./log-game-sheet";
import { DiaryRow, gameHref } from "./parts";
import { PlatformsSheet, useMyPlatforms } from "./platforms-sheet";
import { useDiaryLogs, useProfileStats } from "./profile-diary-sections";
import { PersonalScope, useDiary } from "./scope";
import { LikedMark, Stars, heartColor } from "./stars";
import { useDiaryActions } from "./use-diary-actions";

const TABS = ["diario", "jogos", "listas", "favoritos"] as const;
type Tab = (typeof TABS)[number];
const tabOptions: Array<{ value: Tab; label: string }> = [
  { value: "diario", label: "Diário" },
  { value: "jogos", label: "Jogos" },
  { value: "listas", label: "Listas" },
  { value: "favoritos", label: "Favoritos" },
];

// ---------------------------------------------------------------- Diário

function DiarySkeleton() {
  return (
    <div className="space-y-6" aria-label="Carregando o diário">
      {[4, 3].map((rows, group) => (
        <div key={group}>
          <Skeleton className="mb-2 ml-4 h-4 w-32" />
          <div className="card divide-y divide-separator overflow-hidden">
            {Array.from({ length: rows }).map((_, index) => (
              <div key={index} className="flex min-h-[4.25rem] items-center gap-3 px-4 py-2">
                <Skeleton className="h-9 w-9" />
                <Skeleton className="aspect-[3/4] w-11 rounded-[8px]" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/5" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function DiaryTab({ onLog }: { onLog: () => void }) {
  const { supabase, userId } = useDiary();
  const { show } = useToast();
  const diary = useDiaryLogs(userId);
  const [opened, setOpened] = useState<DiaryEntry | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  async function loadMore() {
    if (!diary.data || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchDiaryPage(supabase, userId!, { offset: diary.data.entries.length });
      diary.setData((current) => {
        const known = new Set((current?.entries || []).map((entry) => entry.id));
        return { entries: [...(current?.entries || []), ...page.entries.filter((entry) => !known.has(entry.id))], hasMore: page.hasMore };
      });
    } catch (error) {
      show({ message: diaryErrorMessage(error, "Não foi possível carregar mais registros."), tone: "error" });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="max-w-3xl">
      <QueryState
        query={diary}
        skeleton={<DiarySkeleton />}
        empty={
          <EmptyState
            icon={<NotebookPen />}
            title="Seu diário está vazio"
            message="Registre o que você jogou: a data, uma nota, se curtiu e, se quiser, uma resenha."
            action={
              <Button onClick={onLog}>
                <Plus aria-hidden />
                Registrar um jogo
              </Button>
            }
          />
        }
      >
        {(page) => (
          <div className="space-y-6">
            {groupByMonth(page.entries).map((month) => (
              <section key={month.key} aria-label={month.label}>
                <div className="mb-1.5 flex items-end justify-between gap-3 px-4">
                  <h2 className="text-footnote font-medium uppercase tracking-wide text-label-2">{month.label}</h2>
                  <span className="tabular text-footnote text-label-2">
                    {month.entries.length} {month.entries.length === 1 ? "registro" : "registros"}
                  </span>
                </div>
                <ul className="card divide-y divide-separator overflow-hidden">
                  {month.entries.map((entry) => (
                    <DiaryRow key={entry.id} entry={entry} onOpen={() => setOpened(entry)} />
                  ))}
                </ul>
              </section>
            ))}
            {page.hasMore && (
              <div className="flex justify-center">
                <Button variant="gray" loading={loadingMore} onClick={() => void loadMore()}>
                  Mostrar mais antigos
                </Button>
              </div>
            )}
          </div>
        )}
      </QueryState>
      <LogDetailSheet entry={opened} onClose={() => setOpened(null)} />
    </div>
  );
}

// ---------------------------------------------------------------- Jogos (status shelves)

type ShelfSort = "recent" | "title" | "year";
const shelfSorts: Array<[ShelfSort, string]> = [
  ["recent", "Atualizados recentemente"],
  ["title", "Título: A–Z"],
  ["year", "Lançamento mais recente"],
];

function sortShelf(entries: readonly ShelfEntry[], sort: ShelfSort) {
  const sorted = [...entries];
  if (sort === "title") sorted.sort((a, b) => a.game.title.localeCompare(b.game.title, "pt-BR"));
  else if (sort === "year") sorted.sort((a, b) => (b.game.release_year || 0) - (a.game.release_year || 0));
  else sorted.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return sorted;
}

/** Every game with a status, for the shelves. */
function useShelves() {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<ShelfEntry[]>(
    diaryKeys.shelves(userId || ""),
    () => (isDemo ? Promise.resolve([]) : fetchShelves(supabase, userId!)),
    Boolean(userId),
  );
}

function ShelvesTab({ onLog }: { onLog: (game: DiaryGame) => void }) {
  const actions = useDiaryActions();
  const shelvesQuery = useShelves();
  const platforms = useMyPlatforms();
  const [stored, setStored] = usePersistentState<string>("diary:shelf", "");
  const [sort, setSort] = usePersistentState<ShelfSort>("diary:shelf-sort", "recent");
  const [adding, setAdding] = useState(false);
  const [consolesOpen, setConsolesOpen] = useState(false);
  const shelves = useMemo(() => shelvesByStatus(shelvesQuery.data || []), [shelvesQuery.data]);
  // Until the person picks a shelf, open the first one that has games.
  const shelf: GameStatus = isGameStatus(stored) ? stored : GAME_STATUSES.find((status) => shelves[status].length > 0) || "want";
  const games = useMemo(() => sortShelf(shelves[shelf], sort), [shelf, shelves, sort]);
  const statusOf = useMemo(() => new Map((shelvesQuery.data || []).map((entry) => [entry.game.id, entry.status])), [shelvesQuery.data]);
  const onShelf = useMemo(() => new Set(shelves[shelf].map((entry) => entry.game.id)), [shelf, shelves]);
  const consoleNames = (platforms.data || []).map((item) => item.abbreviation || item.name);

  return (
    <div className="space-y-4">
      <ChipRow label="Prateleira" exclusive>
        {GAME_STATUSES.map((status) => {
          const Icon = statusIcons[status];
          return (
            <Chip key={status} role="radio" selected={status === shelf} onClick={() => setStored(status)}>
              <Icon aria-hidden />
              {GAME_STATUS_LABELS[status]}
              <span className="tabular min-w-[1ch] text-footnote opacity-80">{shelvesQuery.data ? shelves[status].length : ""}</span>
            </Chip>
          );
        })}
      </ChipRow>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              aria-label={`Ordenar: ${shelfSorts.find(([value]) => value === sort)?.[1]}`}
              className="hit -ml-1 inline-flex h-9 min-w-0 items-center gap-1.5 rounded-button px-1 text-subhead text-label-2 transition-colors hover:text-label"
            >
              <ArrowUpDown aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{shelfSorts.find(([value]) => value === sort)?.[1]}</span>
            </button>
          </MenuTrigger>
          <MenuContent align="start">
            <MenuLabel>Ordenar por</MenuLabel>
            {shelfSorts.map(([value, label]) => (
              <MenuItem key={value} onSelect={() => setSort(value)} icon={value === sort ? <Check className="text-accent-text" /> : undefined}>
                {label}
                {value === sort && <span className="sr-only"> (atual)</span>}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
        <Button variant="tinted" size="sm" onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          Adicionar
        </Button>
      </div>

      <QueryState query={shelvesQuery} skeleton={<PosterGrid><PosterGridSkeleton count={8} /></PosterGrid>}>
        {() =>
          games.length > 0 ? (
            <PosterGrid>
              {games.map((entry) => (
                <PosterCard
                  key={entry.game.id}
                  href={gameHref(entry.game.id)}
                  title={entry.game.title}
                  src={entry.game.image_url}
                  meta={
                    <>
                      <Stars rating={entry.rating} size="sm" compact />
                      {entry.liked && <LikedMark />}
                    </>
                  }
                  overlay={
                    <GameStatusMenu
                      compact
                      game={entry.game}
                      status={entry.status}
                      extra={
                        <MenuItem onSelect={() => onLog(entry.game)} icon={<NotebookPen />}>
                          Registrar
                        </MenuItem>
                      }
                    />
                  }
                />
              ))}
            </PosterGrid>
          ) : (
            <EmptyState
              icon={(() => {
                const Icon = statusIcons[shelf];
                return <Icon />;
              })()}
              title={`Nada em ${GAME_STATUS_LABELS[shelf]}`}
              message="Adicione um jogo aqui, ou mude o status de um jogo pelo menu dele."
              action={
                <Button variant="tinted" onClick={() => setAdding(true)}>
                  <Plus aria-hidden />
                  Adicionar jogo
                </Button>
              }
            />
          )
        }
      </QueryState>

      {/* Below a grid of unknown height: it only enters once the grid is there, so it never moves. */}
      {shelvesQuery.data && (
        <ListSection className="max-w-3xl pt-4" footer="Seus consoles viram sugestões de plataforma ao registrar um jogo.">
          <ListRow
            title="Meus consoles"
            trailing={<span className="max-w-[45vw] truncate sm:max-w-xs">{platforms.data ? consoleNames.join(", ") || "Nenhum" : ""}</span>}
            chevron
            onClick={() => setConsolesOpen(true)}
          />
        </ListSection>
      )}

      <Sheet open={adding} onOpenChange={setAdding} title={`Adicionar a ${GAME_STATUS_LABELS[shelf]}`}>
        <GamePicker
          taken={onShelf}
          suggestions={[]}
          onPick={(game) => {
            setAdding(false);
            void actions.setStatus(game, shelf, statusOf.get(game.id) ?? null);
          }}
        />
      </Sheet>
      <PlatformsSheet open={consolesOpen} onOpenChange={setConsolesOpen} />
    </div>
  );
}

// ---------------------------------------------------------------- Listas

function ListsTab() {
  const { userId } = useDiary();
  const router = useRouter();
  const lists = useLists(userId);
  const [creating, setCreating] = useState(false);
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p className="tabular text-subhead text-label-2">
          {lists.data ? `${lists.data.length} ${lists.data.length === 1 ? "lista" : "listas"}` : ""}
        </p>
        <Button variant="tinted" size="sm" onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          Nova lista
        </Button>
      </div>
      <QueryState
        query={lists}
        skeleton={
          <ListGrid>
            <ListCardSkeleton />
            <ListCardSkeleton />
          </ListGrid>
        }
        empty={
          <EmptyState
            icon={<LayoutList />}
            title="Nenhuma lista ainda"
            message="Junte jogos por tema: os melhores do ano, o que jogar no fim de semana, um top 10 ranqueado."
            action={
              <Button onClick={() => setCreating(true)}>
                <Plus aria-hidden />
                Criar lista
              </Button>
            }
          />
        }
      >
        {(items) => (
          <ListGrid>
            {items.map((list) => (
              <ListCard key={list.id} list={list} />
            ))}
          </ListGrid>
        )}
      </QueryState>
      <ListEditorSheet open={creating} onOpenChange={setCreating} onSaved={(list) => router.push(listPath(list.id))} />
    </div>
  );
}

// ---------------------------------------------------------------- Favoritos

function FavoritesTab() {
  const { userId } = useDiary();
  const actions = useDiaryActions();
  const favorites = useFavorites(userId);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const entries = favorites.data || [];
  const highlights = entries.filter((entry) => entry.position).slice(0, FAVORITE_SLOTS);
  const others = entries.filter((entry) => !entry.position);
  const taken = useMemo(() => new Set((favorites.data || []).map((entry) => entry.game.id)), [favorites.data]);

  return (
    <div className="space-y-8">
      <section className="max-w-3xl">
        <SectionHeader
          title="No seu perfil"
          action={
            <Button variant="plain" size="sm" onClick={() => setEditing(true)}>
              Editar
            </Button>
          }
        />
        <p className="mt-0.5 text-subhead text-label-2">Os quatro jogos de destaque, na ordem que você escolher.</p>
        <ul className="mt-3 grid grid-cols-4 gap-2 sm:gap-3">
          {Array.from({ length: FAVORITE_SLOTS }).map((_, index) => {
            const entry = highlights[index];
            return (
              <li key={entry?.game.id || index} className="min-w-0">
                {entry ? (
                  <Link href={gameHref(entry.game.id)} className="block rounded-[calc(var(--r-card)-4px)]" title={entry.game.title}>
                    <Poster src={entry.game.image_url} title={entry.game.title} className="w-full press:scale-[0.97]" />
                  </Link>
                ) : !favorites.data ? (
                  <Skeleton className="aspect-[3/4] w-full rounded-[calc(var(--r-card)-4px)]" />
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    aria-label={`Escolher o favorito ${index + 1}`}
                    className="grid aspect-[3/4] w-full place-items-center rounded-[calc(var(--r-card)-4px)] bg-fill-4 text-label-2 shadow-[inset_0_0_0_1px_var(--separator)] transition-colors hover:bg-fill-3 hover:text-label"
                  >
                    <Plus aria-hidden className="size-6" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <SectionHeader
          title="Outros favoritos"
          action={
            <Button variant="tinted" size="sm" onClick={() => setAdding(true)}>
              <Plus aria-hidden />
              Adicionar
            </Button>
          }
        />
        <div className="mt-3">
          {!favorites.data ? (
            <PosterGrid>
              <PosterGridSkeleton count={4} />
            </PosterGrid>
          ) : others.length > 0 ? (
            <PosterGrid>
              {others.map((entry) => (
                <PosterCard
                  key={entry.game.id}
                  href={gameHref(entry.game.id)}
                  title={entry.game.title}
                  src={entry.game.image_url}
                  meta={entry.game.release_year || ""}
                  overlay={
                    <IconButton
                      label={`Remover ${entry.game.title} dos favoritos`}
                      variant="glass"
                      size="sm"
                      aria-pressed
                      onClick={() => void actions.setFavorite(entry.game, false)}
                    >
                      <Heart className={cn("fill-current", heartColor)} />
                    </IconButton>
                  }
                />
              ))}
            </PosterGrid>
          ) : (
            <EmptyState compact icon={<Heart />} title="Sem outros favoritos" message="Marque com ♥ os jogos que você mais gosta, quantos quiser." />
          )}
        </div>
      </section>

      <FavoritesEditor open={editing} onOpenChange={setEditing} />
      <Sheet open={adding} onOpenChange={setAdding} title="Adicionar favorito">
        <GamePicker
          taken={taken}
          onPick={(game) => {
            setAdding(false);
            void actions.setFavorite(game, true);
          }}
        />
      </Sheet>
    </div>
  );
}

// ---------------------------------------------------------------- screen

function Screen() {
  const { userId } = useDiary();
  const [tab, setTab] = useUrlTab<Tab>("aba", TABS, "diario");
  const stats = useProfileStats(userId);
  // The four segments load together, so switching between them never waits (not even the first time).
  useDiaryLogs(userId);
  useShelves();
  useLists(userId);
  useFavorites(userId);
  const [logOpen, setLogOpen] = useState(false);
  const [logGame, setLogGame] = useState<DiaryGame | null>(null);
  const numbers = stats.data?.visible ? stats.data : null;
  const year = new Date().getFullYear();
  const openLog = (game: DiaryGame | null = null) => {
    setLogGame(game);
    setLogOpen(true);
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display hidden text-large-title text-label min-[900px]:block">Diário</h1>
          {/* Two short lines of fixed height: they fit beside the button in every theme's font and never move it. */}
          <p className="tabular h-10 text-subhead text-label-2 min-[900px]:h-5">
            {numbers && (
              <>
                <span className="block truncate min-[900px]:inline">
                  {numbers.games_this_year} {numbers.games_this_year === 1 ? "jogo" : "jogos"} em {year}
                </span>
                <span aria-hidden className="hidden min-[900px]:inline"> · </span>
                <span className="block truncate min-[900px]:inline">
                  {numbers.finished} {numbers.finished === 1 ? "zerado" : "zerados"}
                </span>
              </>
            )}
          </p>
        </div>
        <Button onClick={() => openLog()}>
          <BookOpen aria-hidden />
          Registrar
        </Button>
      </header>
      <Segmented label="Seções do diário" value={tab} onChange={setTab} options={tabOptions} className="flex sm:max-w-md" />
      {tab === "diario" && <DiaryTab onLog={() => openLog()} />}
      {tab === "jogos" && <ShelvesTab onLog={openLog} />}
      {tab === "listas" && <ListsTab />}
      {tab === "favoritos" && <FavoritesTab />}
      <LogGameSheet open={logOpen} onOpenChange={setLogOpen} game={logGame} />
    </div>
  );
}

/** The personal diary: Diário (logs by month) · Jogos (status shelves) · Listas · Favoritos. */
export function DiaryScreen() {
  return (
    <PersonalScope>
      <Screen />
    </PersonalScope>
  );
}
