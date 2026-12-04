"use client";

import { useMemo, useRef, useState } from "react";
import { Gamepad2, Heart, ListFilter, Plus, SearchX } from "lucide-react";
import {
  EMPTY_SHELF_FILTERS,
  GAME_STATUSES,
  GAME_STATUS_LABELS,
  SHELF_ORDER_LABELS,
  activeShelfFilters,
  filterShelf,
  formatStarsNumber,
  shelfFacets,
  type GameStatus,
  type LibraryEntry,
  type ShelfFilters,
  type ShelfOrder,
} from "@clube-do-jogo/domain";
import { platformCatalog } from "@clube-do-jogo/domain/catalog-taxonomy";
import { FavoritesEditor } from "@/components/diary/favorites-editor";
import { GamePicker } from "@/components/diary/game-picker";
import { PlatformsSheet, useMyPlatforms } from "@/components/diary/platforms-sheet";
import { personal } from "@/components/diary/scope";
import { LikedMark, Stars } from "@/components/diary/stars";
import { useDiaryActions } from "@/components/diary/use-diary-actions";
import { GameCollection, GameCollectionSkeleton, type GameEntry } from "@/components/game/game-card";
import { GameDisplayMenu } from "@/components/game/game-display";
import { Button, IconButton } from "@/components/ui/button";
import { ChipTabs } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { SearchField } from "@/components/ui/search-field";
import { RowSelect, type SelectOption } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { TabPanel } from "@/components/ui/tab-swipe";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { countGames, type DiaryGame } from "@/lib/diary";
import { useLibrary } from "./use-library";

const ORDERS = Object.entries(SHELF_ORDER_LABELS) as Array<[ShelfOrder, string]>;
const MIN_RATINGS = [10, 9, 8, 7, 6, 4, 2];
const NO_FILTERS = { console: null, genero: null, ano: null, nota: null };
const platformNames = new Map<number, string>(platformCatalog.map((item) => [item.id, item.name]));

function useFilters() {
  const params = useUrlParams();
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? params.get("busca") ?? "";
  const filters = useMemo<ShelfFilters>(() => {
    const number = (key: string) => Number(params.get(key)) || null;
    return {
      ...EMPTY_SHELF_FILTERS,
      status: GAME_STATUSES.find((status) => status === params.get("status")) ?? null,
      favorites: params.get("favoritos") === "1",
      platformId: number("console"),
      genre: params.get("genero"),
      year: number("ano"),
      minRating: number("nota"),
      order: ORDERS.find(([order]) => order === params.get("ordem"))?.[0] ?? EMPTY_SHELF_FILTERS.order,
      text,
    };
  }, [params, text]);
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

function shelfEntry({ game, rating, liked }: LibraryEntry<DiaryGame>): GameEntry {
  return {
    game,
    meta: (rating || liked) && (
      <>
        <Stars rating={rating} size="sm" compact />
        {liked && <LikedMark />}
      </>
    ),
  };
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
            options={MIN_RATINGS.map((rating) => ({ value: String(rating), label: `${formatStarsNumber(rating)} ★` }))}
          />
        </ListSection>
      </div>
    </Sheet>
  );
}

type ShelfSection = GameStatus | "all" | "favorites";

export const LibraryGames = personal(function LibraryGames() {
  const actions = useDiaryActions();
  const { shelves, favorites, entries, everything, favoriteIds } = useLibrary();
  const { filters, setText, keepText, clear } = useFilters();
  const [filtering, setFiltering] = useState(false);
  const [consolesOpen, setConsolesOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const movedFrom = useRef(new Map<string, GameStatus | null>());
  const openAdding = (open: boolean) => {
    movedFrom.current.clear();
    setAdding(open);
  };
  const [organizing, setOrganizing] = useState(false);

  const games = useMemo(() => filterShelf(everything, filters, favoriteIds).map(shelfEntry), [everything, favoriteIds, filters]);
  const statusOf = useMemo(() => new Map(entries.map((entry) => [entry.game.id, entry.status])), [entries]);
  const counts = useMemo(() => {
    const totals = new Map<GameStatus, number>();
    for (const { status } of entries) totals.set(status, (totals.get(status) || 0) + 1);
    return totals;
  }, [entries]);
  const active = activeShelfFilters(filters);
  const narrowed = active > 0 || Boolean(filters.text.trim());
  const target = filters.status ?? "want";
  const taken = useMemo(
    () => (filters.favorites ? favoriteIds : new Set(entries.filter((entry) => entry.status === target).map((entry) => entry.game.id))),
    [entries, favoriteIds, filters.favorites, target],
  );
  const section: ShelfSection = filters.favorites ? "favorites" : (filters.status ?? "all");
  const sections: Array<{ value: ShelfSection; name: string; count: number }> = [
    { value: "all", name: "Todos", count: everything.length },
    ...GAME_STATUSES.map((status) => ({ value: status, name: GAME_STATUS_LABELS[status], count: counts.get(status) || 0 })),
    { value: "favorites", name: "Favoritos", count: favoriteIds.size },
  ];
  const addTitle = filters.favorites ? "Adicionar favorito" : `Adicionar a ${GAME_STATUS_LABELS[target]}`;

  return (
    <Page width="lg" className="space-y-4">
      <PageHeader
        title="Jogos"
        back="/biblioteca"
        trailing={
          <IconButton label="Adicionar jogo" variant="tinted" onClick={() => openAdding(true)}>
            <Plus />
          </IconButton>
        }
      />
      <ChipTabs
        id="biblioteca-jogos"
        label="Situação"
        value={section}
        onChange={(next) =>
          replaceUrlParams({ status: next === "all" || next === "favorites" ? null : next, favoritos: next === "favorites" ? "1" : null })
        }
        options={sections.map(({ value, name, count }) => ({
          value,
          label: (
            <>
              {name}
              <span className="tabular min-w-[1ch] text-footnote opacity-80">{shelves.data ? count : ""}</span>
            </>
          ),
        }))}
      />
      <div className="flex items-center gap-2">
        <SearchField
          value={filters.text}
          onValueChange={setText}
          onBlur={keepText}
          label="Buscar nos meus jogos"
          placeholder="Buscar"
          containerClassName="flex-1"
        />
        <IconButton label={active ? `Filtros (${active})` : "Filtros"} variant={active ? "tinted" : "gray"} onClick={() => setFiltering(true)}>
          <ListFilter />
        </IconButton>
        <GameDisplayMenu
          sort={{
            value: filters.order,
            options: ORDERS,
            onChange: (order) => replaceUrlParams({ ordem: order === EMPTY_SHELF_FILTERS.order ? null : order }),
          }}
        />
      </div>

      <TabPanel id="biblioteca-jogos" group="biblioteca-jogos" value={section} className="min-h-[60svh] space-y-4">
        {shelves.data && (narrowed || filters.favorites) && (
          <div className="flex min-h-9 items-center justify-between gap-3">
            <p role="status" className="tabular text-subhead text-label-2">
              {countGames(games.length)}
            </p>
            {narrowed ? (
              <Button variant="plain" size="sm" onClick={clear}>
                Limpar filtros
              </Button>
            ) : (
              <Button variant="plain" size="sm" disabled={!favorites.data?.length} onClick={() => setOrganizing(true)}>
                Organizar
              </Button>
            )}
          </div>
        )}

        <QueryState query={shelves} skeleton={<GameCollectionSkeleton />}>
          {() =>
            games.length > 0 ? (
              <GameCollection key={`${filters.status}:${filters.favorites}`} entries={games} showStatus={!filters.status} />
            ) : narrowed ? (
              <EmptyState icon={<SearchX />} title="Nenhum jogo com esses filtros" />
            ) : (
              <EmptyState
                icon={filters.favorites ? <Heart /> : <Gamepad2 />}
                title={filters.favorites ? "Nenhum favorito ainda" : filters.status ? `Nada em ${GAME_STATUS_LABELS[filters.status]}` : "Nenhum jogo ainda"}
                action={
                  <Button variant="tinted" onClick={() => openAdding(true)}>
                    <Plus aria-hidden />
                    Adicionar jogo
                  </Button>
                }
              />
            )
          }
        </QueryState>
      </TabPanel>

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
      <Sheet open={adding} onOpenChange={openAdding} title={addTitle}>
        <GamePicker
          taken={taken}
          suggestions={filters.favorites ? undefined : []}
          onPick={(game) => {
            if (filters.favorites) return actions.setFavorite(game, true);
            const previous = statusOf.get(game.id) ?? null;
            movedFrom.current.set(game.id, previous);
            return actions.setStatus(game, target, previous);
          }}
          onRemove={(game) =>
            filters.favorites ? actions.setFavorite(game, false) : actions.setStatus(game, movedFrom.current.get(game.id) ?? null, target)
          }
        />
      </Sheet>
    </Page>
  );
});
