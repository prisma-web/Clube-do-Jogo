import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession, useFavoriteActions, useLibrary, useMyPlatforms } from '@clube-do-jogo/client';
import type { DiaryGame } from '@clube-do-jogo/data';
import {
  activeShelfFilters,
  countGames,
  libraryHref,
  libraryLabels,
  EMPTY_SHELF_FILTERS,
  filterShelf,
  formatRating,
  GAME_STATUS_LABELS,
  LIBRARY_SHELF_PREVIEW,
  libraryListCountLabel,
  libraryListFilters,
  libraryListHref,
  libraryListOf,
  libraryListTitle,
  libraryShelves,
  SHELF_MIN_RATINGS,
  SHELF_ORDER_LABELS,
  shelfFacets,
  type LibraryEntry,
  type LibraryList,
  type ShelfFilters,
  type ShelfOrder,
} from '@clube-do-jogo/domain';
import { platformCatalog } from '@clube-do-jogo/domain/catalog-taxonomy';
import { PlatformsSheet } from '@/areas/account/consoles';
import { SectionsSkeleton } from '@/areas/home/parts';
import { useApp } from '@/boot/app-provider';
import { GameCollectionList, GameDisplayMenu, type GameEntry } from '@/components/GameCollection';
import { GameCard } from '@/components/GameCard';
import { GameMenuScope } from '@/components/game-menu';
import { toRegistroGame } from '@/components/registro-store';
import { go } from '@/lib/nav';
import { useRatingScale } from '@/lib/rating-scale';
import { Icon, Press, Text } from '@/ui/base';
import { bounded } from '@/ui/bounded';
import { Button, IconButton } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { ListRow, ListSection } from '@/ui/list';
import { SearchField } from '@/ui/fields';
import { RowSelect } from '@/ui/select';
import { ListScreen } from '@/ui/screen';
import { HorizontalScroller } from '@/ui/scroller';
import { Sheet } from '@/ui/sheet';
import { GamePicker } from './GamePicker';
import { OrganizeFavorites } from './OrganizeFavorites';
import { useShelfMove } from './use-shelf-move';

type Narrowing = Omit<ShelfFilters, 'status' | 'favorites'>;
const ORDERS = Object.entries(SHELF_ORDER_LABELS) as Array<[ShelfOrder, string]>;
const platformNames = new Map<number, string>(platformCatalog.map((item) => [item.id, item.name]));

function initialNarrowing(params: Record<string, string | undefined>): Narrowing {
  const number = (key: string) => Number(params[key]) || null;
  return {
    platformId: number('console'),
    genre: params.genero ?? null,
    year: number('ano'),
    minRating: number('nota'),
    order: ORDERS.find(([order]) => order === params.ordem)?.[0] ?? EMPTY_SHELF_FILTERS.order,
    text: params.busca ?? '',
  };
}

function shelfEntry({ game, rating }: LibraryEntry<DiaryGame>): GameEntry {
  return { game: toRegistroGame(game), rating };
}

const SHELF_ROWS_MAX = 12;
const shelfKey = (entry: LibraryEntry<DiaryGame>) => entry.game.id;

function FilterRow<T extends string | number>({ label, value, options, onChange }: { label: string; value: T | null; options: readonly { value: T; label: string }[]; onChange: (value: T | null) => void }) {
  return (
    <ListRow
      title={label}
      trailing={
        <RowSelect
          label={label}
          value={value === null ? '' : String(value)}
          onValueChange={(next) => onChange(options.find((option) => String(option.value) === next)?.value ?? null)}
          options={[{ value: '', label: 'Todos' }, ...options.map((option) => ({ value: String(option.value), label: option.label }))]}
        />
      }
    />
  );
}

function FilterSheet({ open, onClose, entries, filters, onChange, onClear, onEditConsoles }: { open: boolean; onClose: () => void; entries: readonly LibraryEntry<DiaryGame>[]; filters: ShelfFilters; onChange: (patch: Partial<Narrowing>) => void; onClear: () => void; onEditConsoles: () => void }) {
  const mine = useMyPlatforms();
  const [scale] = useRatingScale();
  const facets = useMemo(() => shelfFacets(entries), [entries]);
  const consoles = useMemo(() => {
    const owned = new Set((mine.data ?? []).map((item) => item.igdb_platform_id));
    return facets.platformIds
      .flatMap((id) => {
        const name = platformNames.get(id);
        return name ? [{ value: id, label: name, owned: owned.has(id) }] : [];
      })
      .sort((a, b) => Number(b.owned) - Number(a.owned) || a.label.localeCompare(b.label, 'pt-BR'));
  }, [facets, mine.data]);
  return (
    <Sheet open={open} onClose={onClose} title="Filtros" trailing={<Button variant="plain" size="sm" title="Limpar" disabled={!activeShelfFilters(filters)} onPress={onClear} />}>
      <View className="gap-6 pb-2">
        <ListSection>
          <FilterRow label="Console" value={filters.platformId} options={consoles} onChange={(platformId) => onChange({ platformId })} />
          <ListRow title="Editar meus consoles" chevron onPress={onEditConsoles} />
        </ListSection>
        <ListSection>
          <FilterRow label="Gênero" value={filters.genre} options={facets.genres.map((genre) => ({ value: genre, label: genre }))} onChange={(genre) => onChange({ genre })} />
          <FilterRow label="Ano" value={filters.year} options={facets.years.map((year) => ({ value: year, label: String(year) }))} onChange={(year) => onChange({ year })} />
          <FilterRow
            label="Nota mínima"
            value={filters.minRating}
            options={SHELF_MIN_RATINGS.map((rating) => ({ value: rating, label: scale === 5 ? `${formatRating(rating, scale)} ★` : formatRating(rating, scale) }))}
            onChange={(minRating) => onChange({ minRating })}
          />
        </ListSection>
      </View>
    </Sheet>
  );
}

function CollectionSkeleton() {
  return (
    <View accessibilityLabel="Carregando jogos" className="flex-row flex-wrap gap-3">
      {[0, 1, 2, 3].map((index) => (
        <View key={index} style={{ width: '47%' }}>
          <Skeleton className="aspect-[264/374] w-full" />
          <Skeleton className="mt-2 h-4 w-4/5" />
        </View>
      ))}
    </View>
  );
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <EmptyState icon="alert-circle" title="Não foi possível carregar" message={message} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={onRetry} />} />;
}

function ShelfHeader({ list, count }: { list: LibraryList; count: number }) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Press feedback="none" label={libraryListCountLabel(list, count)} onPress={() => go(libraryListHref(list))} className="min-h-11 min-w-0 flex-row items-center gap-1">
        <Text accessibilityRole="header" display numberOfLines={1} className="tabular text-title3 text-label">
          {libraryListCountLabel(list, count)}
        </Text>
        <Icon name="chevron-right" size={20} color="label-3" />
      </Press>
      <Press feedback="none" label={`${libraryLabels.seeAll}: ${libraryListTitle(list)}`} onPress={() => go(libraryListHref(list))} className="min-h-11 shrink-0 justify-center">
        <Text className="text-subhead text-accent-text">{libraryLabels.seeAll}</Text>
      </Press>
    </View>
  );
}

function LibraryShelf({ list, entries, signedIn }: { list: LibraryList; entries: readonly LibraryEntry<DiaryGame>[]; signedIn: boolean }) {
  const favorites = list === 'favorites';
  const render = useCallback(
    ({ item }: { item: LibraryEntry<DiaryGame> }) => (
      <View className="w-[6.25rem] pt-1">
        <GameCard game={toRegistroGame(item.game)} rating={item.rating} showStatus={favorites} signedIn={signedIn} more={false} />
      </View>
    ),
    [favorites, signedIn],
  );
  return (
    <View>
      <ShelfHeader list={list} count={entries.length} />
      <HorizontalScroller label={libraryListTitle(list)} data={entries.slice(0, LIBRARY_SHELF_PREVIEW)} renderItem={render} keyExtractor={shelfKey} />
    </View>
  );
}

export function LibraryShelves({ onAdd }: { onAdd: () => void }) {
  const { userId, isDemo } = useApp();
  const { shelves, everything, favoriteIds } = useLibrary();
  const rows = useMemo(() => libraryShelves(everything, favoriteIds), [everything, favoriteIds]);
  if (!shelves.data) return shelves.error ? <LoadError message={shelves.error.message} onRetry={() => void shelves.refetch()} /> : <SectionsSkeleton />;
  if (rows.length === 0) return <EmptyState icon="gamepad-2" title="Nenhum jogo ainda" action={<Button variant="tinted" icon="plus" title={libraryLabels.add.jogos} onPress={onAdd} />} />;
  return (
    <GameMenuScope>
      <View className="gap-3">
        <Press feedback="scale" label={libraryListCountLabel('all', everything.length)} onPress={() => go(libraryListHref('all'))} className="min-h-9 flex-row items-center gap-0.5 self-start rounded-button bg-fill-4 pl-3 pr-2">
          <Text className="tabular text-subhead text-label-2">{libraryListCountLabel('all', everything.length)}</Text>
          <Icon name="chevron-right" size={16} color="label-3" />
        </Press>
        {bounded(rows, SHELF_ROWS_MAX).map(({ list, entries }) => (
          <LibraryShelf key={list} list={list} entries={entries} signedIn={!!userId || isDemo} />
        ))}
      </View>
    </GameMenuScope>
  );
}

export function LibraryListPage() {
  const params = useLocalSearchParams<Record<string, string>>();
  const list = libraryListOf(params) ?? 'all';
  const session = useClientSession();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <ListScreen
        back={libraryHref()}
        title={libraryListTitle(list)}
        trailing={<IconButton icon="plus" label={libraryLabels.add.jogos} variant="tinted" onPress={() => setAdding(true)} />}
        onRefresh={() => Promise.all([keys.shelves(session), keys.favorites(session)].map((queryKey) => queryClient.refetchQueries({ queryKey })))}
      >
        <LibraryFullList list={list} onAdd={() => setAdding(true)} />
      </ListScreen>
      <AddToShelfSheet list={list} open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

function LibraryFullList({ list, onAdd }: { list: LibraryList; onAdd: () => void }) {
  const params = useLocalSearchParams<Record<string, string>>();
  const { userId, isDemo } = useApp();
  const { shelves, favorites, everything, favoriteIds } = useLibrary();
  const [narrowing, setNarrowing] = useState<Narrowing>(() => initialNarrowing(params));
  const [filtering, setFiltering] = useState(false);
  const [consolesOpen, setConsolesOpen] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const filters: ShelfFilters = useMemo(() => ({ ...narrowing, ...libraryListFilters(list) }), [narrowing, list]);
  const patch = (next: Partial<Narrowing>) => setNarrowing({ ...narrowing, ...next });
  const active = activeShelfFilters(filters);
  const narrowed = active > 0 || !!filters.text.trim();
  const clear = () => setNarrowing({ ...initialNarrowing({}), order: narrowing.order });
  const games = useMemo(() => filterShelf(everything, filters, favoriteIds).map((entry) => ({ ...shelfEntry(entry), showStatus: !filters.status })), [everything, filters, favoriteIds]);

  const header = (
    <View className="gap-4">
      <View className="flex-row items-center gap-2">
        <SearchField value={filters.text} onChangeText={(text) => patch({ text })} placeholder="Buscar" accessibilityLabel="Buscar nos meus jogos" className="flex-1" />
        <IconButton icon="list-filter" label={active ? `Filtros (${active})` : 'Filtros'} variant={active ? 'tinted' : 'gray'} onPress={() => setFiltering(true)} />
        <GameDisplayMenu sort={{ value: filters.order, options: ORDERS, onChange: (order) => patch({ order }) }} />
      </View>
      {shelves.data ? (
        <View className="min-h-9 flex-row items-center justify-between gap-3">
          <Text accessibilityLiveRegion="polite" className="tabular text-subhead text-label-2">
            {countGames(games.length)}
          </Text>
          {narrowed ? (
            <Button variant="plain" size="sm" title="Limpar filtros" onPress={clear} />
          ) : filters.favorites ? (
            <Button variant="plain" size="sm" title="Organizar" disabled={!favorites.data?.length} onPress={() => setOrganizing(true)} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
  const empty = !shelves.data ? (
    shelves.error ? (
      <LoadError message={shelves.error.message} onRetry={() => void shelves.refetch()} />
    ) : (
      <CollectionSkeleton />
    )
  ) : narrowed ? (
    <EmptyState icon="search-x" title="Nenhum jogo com esses filtros" />
  ) : (
    <EmptyState
      icon={filters.favorites ? 'heart' : 'gamepad-2'}
      title={filters.favorites ? 'Nenhum favorito ainda' : filters.status ? `Nada em ${GAME_STATUS_LABELS[filters.status]}` : 'Nenhum jogo ainda'}
      action={<Button variant="tinted" icon="plus" title={libraryLabels.add.jogos} onPress={onAdd} />}
    />
  );

  return (
    <>
      <GameCollectionList entries={shelves.data ? games : []} signedIn={!!userId || isDemo} header={header} gap={16} empty={empty} keyboardDismissMode="on-drag" />

      <FilterSheet
        open={filtering}
        onClose={() => setFiltering(false)}
        entries={everything}
        filters={filters}
        onChange={patch}
        onClear={() => patch({ platformId: null, genre: null, year: null, minRating: null })}
        onEditConsoles={() => {
          setFiltering(false);
          setConsolesOpen(true);
        }}
      />
      <PlatformsSheet open={consolesOpen} onClose={() => setConsolesOpen(false)} />
      <OrganizeFavorites open={organizing} onClose={() => setOrganizing(false)} />
    </>
  );
}

export function AddToShelfSheet({ list, open, onClose }: { list: LibraryList; open: boolean; onClose: () => void }) {
  const { entries, favoriteIds } = useLibrary();
  const shelf = useShelfMove();
  const favoriteActions = useFavoriteActions();
  const filter = libraryListFilters(list);
  const target = { favorites: filter.favorites, status: filter.status ?? 'want' };
  const taken = useMemo(() => (target.favorites ? favoriteIds : new Set(entries.filter((entry) => entry.status === target.status).map((entry) => entry.game.id))), [entries, favoriteIds, target.favorites, target.status]);
  return (
    <Sheet
      open={open}
      onClose={() => {
        shelf.start();
        onClose();
      }}
      title={target.favorites ? 'Adicionar favorito' : `Adicionar a ${GAME_STATUS_LABELS[target.status]}`}
      size="full"
    >
      <GamePicker
        taken={taken}
        suggestions={target.favorites ? undefined : []}
        onPick={(game) => (target.favorites ? favoriteActions.setFavorite(game, true) : shelf.add(game, target.status))}
        onRemove={(game) => (target.favorites ? favoriteActions.setFavorite(game, false) : shelf.takeBack(game))}
      />
    </Sheet>
  );
}
