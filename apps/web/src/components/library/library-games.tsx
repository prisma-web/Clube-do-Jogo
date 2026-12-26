"use client";

import { useMemo, useState } from "react";
import { ChevronRight, Gamepad2, Heart, ListFilter, Plus, SearchX } from "lucide-react";
import {
  EMPTY_SHELF_FILTERS,
  GAME_STATUS_LABELS,
  LIBRARY_SHELF_PREVIEW,
  SHELF_MIN_RATINGS,
  SHELF_ORDER_HINTS,
  SHELF_ORDER_LABELS,
  activeShelfFilters,
  filterShelf,
  formatRating,
  freeOrderLabels,
  hasFreeOrder,
  libraryListCountLabel,
  libraryListFilters,
  libraryListHref,
  libraryListTitle,
  libraryShelves,
  shelfFacets,
  shelfOrders,
  type GameStatus,
  type LibraryEntry,
  type LibraryList,
  type ShelfFilters,
  type ShelfOrder,
} from "@clube-do-jogo/domain";
import { platformCatalog } from "@clube-do-jogo/domain/catalog-taxonomy";
import { FavoritesEditor } from "@/components/diary/favorites-editor";
import { GamePicker } from "@/components/diary/game-picker";
import { GameShelf, SectionsSkeleton } from "@/components/home/sections";
import { PlatformsSheet } from "@/components/diary/platforms-sheet";
import { Stars } from "@/components/diary/stars";
import { useFavoriteActions, useLibrary, useLibraryOrderActions, useMyPlatforms, useShelfArrangements } from "@clube-do-jogo/client";
import { useShelfMove } from "@/components/registros/use-shelf-move";
import { GameCollection, GameCollectionSkeleton, GameRowBody, type GameEntry } from "@/components/game/game-card";
import { GameDisplayMenu } from "@/components/game/game-display";
import { SortSheetButton } from "@/components/game/sort-sheet";
import { Grip, SortableItem, SortableList } from "@/components/ui/sortable";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { QueryState } from "@/components/ui/query-state";
import { SearchField } from "@/components/ui/search-field";
import { RowSelect, type SelectOption } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { useRatingScale } from "@/hooks/use-rating-scale";
import { replaceUrlParams, useUrlDialog, useUrlParams, useUrlQuery } from "@/hooks/use-url-state";
import { scrollToPageTop } from "@/lib/scroll-restoration";
import type { DiaryGame } from "@clube-do-jogo/data";
import { countGames, libraryLabels } from "@clube-do-jogo/domain";

const NO_FILTERS = { console: null, genero: null, ano: null, nota: null };
const platformNames = new Map<number, string>(platformCatalog.map((item) => [item.id, item.name]));

function useFilters(list: LibraryList, order: ShelfOrder) {
  const params = useUrlParams();
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? params.get("busca") ?? "";
  const filters = useMemo<ShelfFilters>(() => {
    const number = (key: string) => Number(params.get(key)) || null;
    return {
      ...EMPTY_SHELF_FILTERS,
      ...libraryListFilters(list),
      platformId: number("console"),
      genre: params.get("genero"),
      year: number("ano"),
      minRating: number("nota"),
      order,
      text,
    };
  }, [list, params, text, order]);
  return {
    filters,
    setText: (next: string) => {
      setDraft(next);
      if (!next) replaceUrlParams({ busca: null });
    },
    keepText: () => replaceUrlParams({ busca: text }),
    clear: () => {
      setDraft("");
      replaceUrlParams({ ...NO_FILTERS, busca: null });
    },
  };
}

function shelfEntry({ game, rating }: LibraryEntry<DiaryGame>): GameEntry {
  return { game, meta: <Stars rating={rating} size="sm" /> };
}

function FilterRow({ label, param, value, options }: { label: string; param: string; value: string | number | null; options: SelectOption[] }) {
  return (
    <ListRow
      title={label}
      trailing={
        <RowSelect
          label={label}
          value={String(value ?? "")}
          onValueChange={(next) => replaceUrlParams({ [param]: next })}
          options={[{ value: "", label: "Todos" }, ...options]}
        />
      }
    />
  );
}

function FilterSheet({
  open,
  onOpenChange,
  entries,
  filters,
  onClear,
  onEditConsoles,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: readonly LibraryEntry<DiaryGame>[];
  filters: ShelfFilters;
  onClear: () => void;
  onEditConsoles: () => void;
}) {
  const mine = useMyPlatforms();
  const [scale] = useRatingScale();
  const facets = useMemo(() => shelfFacets(entries), [entries]);
  const consoles = useMemo(() => {
    const owned = new Set((mine.data || []).map((item) => item.igdb_platform_id));
    return facets.platformIds
      .flatMap((id) => {
        const name = platformNames.get(id);
        return name ? [{ value: String(id), label: name, owned: owned.has(id) }] : [];
      })
      .sort((a, b) => Number(b.owned) - Number(a.owned) || a.label.localeCompare(b.label, "pt-BR"));
  }, [facets, mine.data]);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Filtros"
      trailing={
        <Button variant="plain" size="sm" disabled={!activeShelfFilters(filters)} onClick={onClear}>
          Limpar
        </Button>
      }
    >
      <div className="space-y-6">
        <ListSection>
          <FilterRow label="Console" param="console" value={filters.platformId} options={consoles} />
          <ListRow title="Editar meus consoles" chevron onClick={onEditConsoles} />
        </ListSection>
        <ListSection>
          <FilterRow label="Gênero" param="genero" value={filters.genre} options={facets.genres.map((genre) => ({ value: genre, label: genre }))} />
          <FilterRow label="Ano" param="ano" value={filters.year} options={facets.years.map((year) => ({ value: String(year), label: String(year) }))} />
          <FilterRow
            label="Nota mínima"
            param="nota"
            value={filters.minRating}
            options={SHELF_MIN_RATINGS.map((rating) => ({ value: String(rating), label: scale === 5 ? `${formatRating(rating, scale)} ★` : formatRating(rating, scale) }))}
          />
        </ListSection>
      </div>
    </Sheet>
  );
}

function ListLink({ list, className, children, ...props }: { list: LibraryList; className?: string; children: React.ReactNode; "aria-label"?: string }) {
  const [, pushParams] = useUrlQuery();
  const href = libraryListHref(list);
  return (
    <a
      {...props}
      href={href}
      className={className}
      onClick={(event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        pushParams(Object.fromEntries(new URL(href, window.location.href).searchParams));
        scrollToPageTop();
      }}
    >
      {children}
    </a>
  );
}

function useAddSheet() {
  const shelf = useShelfMove();
  const adding = useUrlDialog("adicionar-jogo");
  const setOpen = (open: boolean) => {
    shelf.start();
    if (open) adding.show();
    else adding.close();
  };
  return { shelf, open: adding.open, setOpen };
}

function AddSheet({ list, sheet }: { list: LibraryList; sheet: ReturnType<typeof useAddSheet> }) {
  const actions = useFavoriteActions();
  const { entries, favoriteIds } = useLibrary();
  const { status, favorites } = libraryListFilters(list);
  const target = status ?? "want";
  const taken = useMemo(
    () => (favorites ? favoriteIds : new Set(entries.filter((entry) => entry.status === target).map((entry) => entry.game.id))),
    [entries, favoriteIds, favorites, target],
  );
  return (
    <Sheet open={sheet.open} onOpenChange={sheet.setOpen} title={favorites ? "Adicionar favorito" : `Adicionar a ${GAME_STATUS_LABELS[target]}`}>
      <GamePicker
        restorable
        taken={taken}
        suggestions={favorites ? undefined : []}
        onPick={(game) => (favorites ? actions.setFavorite(game, true) : sheet.shelf.add(game, target))}
        onRemove={(game) => (favorites ? actions.setFavorite(game, false) : sheet.shelf.takeBack(game))}
      />
    </Sheet>
  );
}

function AddGameButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="tinted" onClick={onClick}>
      <Plus aria-hidden />
      {libraryLabels.add.jogos}
    </Button>
  );
}

export function LibraryShelves() {
  const { shelves, everything, favoriteIds } = useLibrary();
  const arrangements = useShelfArrangements();
  const sheet = useAddSheet();
  const rows = useMemo(() => libraryShelves(everything, favoriteIds, arrangements), [everything, favoriteIds, arrangements]);

  return (
    <>
      <QueryState query={shelves} skeleton={<SectionsSkeleton />}>
        {() =>
          rows.length === 0 ? (
            <EmptyState icon={<Gamepad2 />} title="Nenhum jogo ainda" action={<AddGameButton onClick={() => sheet.setOpen(true)} />} />
          ) : (
            <div className="cover-shelf space-y-3 min-[900px]:space-y-8">
              <ListLink
                list="all"
                className="tabular inline-flex min-h-9 items-center gap-0.5 rounded-button bg-fill-4 pl-3 pr-2 text-subhead text-label-2 transition-colors hover:bg-fill-3"
              >
                {libraryListCountLabel("all", everything.length)}
                <ChevronRight aria-hidden className="size-4 text-label-3" />
              </ListLink>
              {rows.map(({ list, entries }) => (
                <section key={list} aria-label={libraryListTitle(list)}>
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-display tabular min-w-0 text-title3 text-label">
                      <ListLink list={list} className="inline-flex min-h-11 items-center gap-1 rounded-button">
                        {libraryListCountLabel(list, entries.length)}
                        <ChevronRight aria-hidden className="size-5 text-label-3" />
                      </ListLink>
                    </h2>
                    <ListLink
                      list={list}
                      aria-label={`${libraryLabels.seeAll}: ${libraryListTitle(list)}`}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-button text-subhead text-accent-text"
                    >
                      {libraryLabels.seeAll}
                    </ListLink>
                  </div>
                  <GameShelf label={libraryListTitle(list)} entries={entries.slice(0, LIBRARY_SHELF_PREVIEW).map(shelfEntry)} showStatus={list === "favorites"} />
                </section>
              ))}
            </div>
          )
        }
      </QueryState>
      <AddSheet list="all" sheet={sheet} />
    </>
  );
}

function OrganizeShelf({ shelf, entries, onDone }: { shelf: GameStatus; entries: readonly LibraryEntry<DiaryGame>[]; onDone: () => void }) {
  const { placeShelfGame } = useLibraryOrderActions();
  const byId = useMemo(() => new Map(entries.map((entry) => [entry.game.id, entry])), [entries]);
  const [pending, setPending] = useState<string[] | null>(null);
  const [seen, setSeen] = useState(entries);
  if (seen !== entries) {
    setSeen(entries);
    setPending(null);
  }
  const ids = pending ?? entries.map((entry) => entry.game.id);
  return (
    <div className="space-y-4">
      <div className="flex min-h-11 items-center gap-3">
        <h2 className="font-display min-w-0 flex-1 truncate text-title3 text-label">{freeOrderLabels.organizing(GAME_STATUS_LABELS[shelf])}</h2>
        <Button onClick={onDone}>{freeOrderLabels.done}</Button>
      </div>
      <p role="status" className="text-subhead text-label-2">
        {freeOrderLabels.organizeHint}
      </p>
      <SortableList
        nearOnly
        items={ids}
        nameOf={(id) => byId.get(id)?.game.title ?? ""}
        onCommit={(next, move) => {
          setPending(next);
          void placeShelfGame(shelf, next.flatMap((id) => byId.get(id) ?? []), move.id);
        }}
        className="card divide-y divide-separator min-[900px]:max-w-3xl"
      >
        {(id) => {
          const entry = byId.get(id);
          if (!entry) return null;
          return (
            <SortableItem key={id} id={id} className="flex min-h-[67px] items-center gap-3 py-[6px] pl-4 pr-1">
              {(handle) => (
                <>
                  <GameRowBody game={entry.game} meta={<Stars rating={entry.rating} size="sm" />} />
                  <Grip label={`Mover ${entry.game.title}`} handle={handle} />
                </>
              )}
            </SortableItem>
          );
        }}
      </SortableList>
      <p className="text-footnote text-label-2">{freeOrderLabels.holdNote}</p>
    </div>
  );
}

export function LibraryFullList({ list }: { list: LibraryList }) {
  const { shelves, favorites, everything, favoriteIds } = useLibrary();
  const arrangement = useShelfArrangements()(list);
  const { setShelfSort } = useLibraryOrderActions();
  const { filters, setText, keepText, clear } = useFilters(list, arrangement.order);
  const [filtering, setFiltering] = useState(false);
  const [consolesOpen, setConsolesOpen] = useState(false);
  const sheet = useAddSheet();
  const [organizing, setOrganizing] = useState(false);
  const [arranging, setArranging] = useState(false);

  const sorted = useMemo(() => filterShelf(everything, filters, favoriteIds, arrangement.placements), [everything, favoriteIds, filters, arrangement.placements]);
  const games = useMemo(() => sorted.map(shelfEntry), [sorted]);
  const active = activeShelfFilters(filters);
  const narrowed = active > 0 || Boolean(filters.text.trim());
  const shelf = hasFreeOrder(filters.status, filters.favorites) ? filters.status : null;
  const title = libraryListTitle(list);

  if (shelf && arranging && !narrowed && shelves.data)
    return <OrganizeShelf shelf={shelf} entries={sorted} onDone={() => setArranging(false)} />;

  return (
    <>
      <div className="flex items-center gap-2">
        <SearchField
          value={filters.text}
          onValueChange={setText}
          onBlur={keepText}
          label="Buscar nos meus jogos"
          placeholder="Buscar"
          containerClassName="flex-1 min-[900px]:max-w-md"
        />
        <IconButton label={active ? `Filtros (${active})` : "Filtros"} variant={active ? "tinted" : "gray"} onClick={() => setFiltering(true)}>
          <ListFilter />
        </IconButton>
        <GameDisplayMenu />
      </div>

      <div className="space-y-4">
        {shelves.data && (
          <div className="flex min-h-9 items-center gap-3">
            <SortSheetButton
              value={filters.order}
              options={shelfOrders(filters.status, filters.favorites)}
              labels={SHELF_ORDER_LABELS}
              hints={SHELF_ORDER_HINTS}
              title={freeOrderLabels.sortTitle(title)}
              footnote={freeOrderLabels.saved(title)}
              onChange={(order) => void setShelfSort(list, order)}
            />
            <p role="status" className="tabular min-w-0 flex-1 truncate text-subhead text-label-2">
              {countGames(games.length)}
            </p>
            {narrowed ? (
              <Button variant="plain" size="sm" onClick={clear}>
                Limpar filtros
              </Button>
            ) : filters.favorites ? (
              <Button variant="plain" size="sm" disabled={!favorites.data?.length} onClick={() => setOrganizing(true)}>
                {freeOrderLabels.organize}
              </Button>
            ) : (
              shelf &&
              games.length > 1 && (
                <Button
                  variant="plain"
                  size="sm"
                  onClick={() => {
                    if (filters.order !== "free") void setShelfSort(list, "free");
                    setArranging(true);
                  }}
                >
                  {freeOrderLabels.organize}
                </Button>
              )
            )}
          </div>
        )}

        <QueryState query={shelves} skeleton={<GameCollectionSkeleton />}>
          {() =>
            games.length > 0 ? (
              <GameCollection key={list} entries={games} showStatus={!filters.status} />
            ) : narrowed ? (
              <EmptyState icon={<SearchX />} title="Nenhum jogo com esses filtros" />
            ) : (
              <EmptyState
                icon={filters.favorites ? <Heart /> : <Gamepad2 />}
                title={filters.favorites ? "Nenhum favorito ainda" : filters.status ? `Nada em ${GAME_STATUS_LABELS[filters.status]}` : "Nenhum jogo ainda"}
                action={<AddGameButton onClick={() => sheet.setOpen(true)} />}
              />
            )
          }
        </QueryState>
      </div>

      <FilterSheet
        open={filtering}
        onOpenChange={setFiltering}
        entries={everything}
        filters={filters}
        onClear={() => replaceUrlParams(NO_FILTERS)}
        onEditConsoles={() => {
          setFiltering(false);
          setConsolesOpen(true);
        }}
      />
      <PlatformsSheet open={consolesOpen} onOpenChange={setConsolesOpen} />
      <FavoritesEditor open={organizing} onOpenChange={setOrganizing} />
      <AddSheet list={list} sheet={sheet} />
    </>
  );
}
