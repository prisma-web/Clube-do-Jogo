import { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { useLocalSearchParams } from 'expo-router';
import { useFavoriteActions, useLibrary, useMyPlatforms } from '@clube-do-jogo/client';
import type { DiaryGame } from '@clube-do-jogo/data';
import {
  activeShelfFilters,
  countGames,
  EMPTY_SHELF_FILTERS,
  filterShelf,
  formatRating,
  GAME_STATUSES,
  GAME_STATUS_LABELS,
  SHELF_MIN_RATINGS,
  SHELF_ORDER_LABELS,
  shelfFacets,
  type GameStatus,
  type LibraryEntry,
  type ShelfFilters,
  type ShelfOrder,
} from '@clube-do-jogo/domain';
import { platformCatalog } from '@clube-do-jogo/domain/catalog-taxonomy';
import { PlatformsSheet } from '@/areas/account/consoles';
import { useApp } from '@/boot/app-provider';
import { GameCollection, GameDisplayMenu, type GameEntry } from '@/components/GameCollection';
import { toRegistroGame } from '@/components/registro-store';
import { useRatingScale } from '@/lib/rating-scale';
import { useBottomRoom } from '@/shell/insets';
import { Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { Chip, ChipRow } from '@/ui/controls';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { ListRow, ListSection } from '@/ui/list';
import { SearchField } from '@/ui/fields';
import { Stars } from '@/ui/rating';
import { RowSelect } from '@/ui/select';
import { TopBar } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { GamePicker } from './GamePicker';
import { OrganizeFavorites } from './OrganizeFavorites';
import { useShelfMove } from './use-shelf-move';

type Section = GameStatus | 'all' | 'favorites';
const SECTIONS: readonly Section[] = ['all', ...GAME_STATUSES, 'favorites'];
const ORDERS = Object.entries(SHELF_ORDER_LABELS) as Array<[ShelfOrder, string]>;
const platformNames = new Map<number, string>(platformCatalog.map((item) => [item.id, item.name]));

function sectionOf(filters: ShelfFilters): Section {
  return filters.favorites ? 'favorites' : (filters.status ?? 'all');
}

function initialFilters(params: Record<string, string | undefined>): ShelfFilters {
  const number = (key: string) => Number(params[key]) || null;
  return {
    ...EMPTY_SHELF_FILTERS,
    status: GAME_STATUSES.find((status) => status === params.status) ?? null,
    favorites: params.favoritos === '1',
    platformId: number('console'),
    genre: params.genero ?? null,
    year: number('ano'),
    minRating: number('nota'),
    order: ORDERS.find(([order]) => order === params.ordem)?.[0] ?? EMPTY_SHELF_FILTERS.order,
    text: params.busca ?? '',
  };
}

function shelfEntry({ game, rating }: LibraryEntry<DiaryGame>): GameEntry {
  return { game: toRegistroGame(game), aside: <Stars rating={rating} size="sm" /> };
}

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

function FilterSheet({ open, onClose, entries, filters, onChange, onClear, onEditConsoles }: { open: boolean; onClose: () => void; entries: readonly LibraryEntry<DiaryGame>[]; filters: ShelfFilters; onChange: (patch: Partial<ShelfFilters>) => void; onClear: () => void; onEditConsoles: () => void }) {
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

export function LibraryGames() {
  const params = useLocalSearchParams<Record<string, string>>();
  const { userId, isDemo } = useApp();
  const { shelves, favorites, entries, everything, favoriteIds } = useLibrary();
  const shelf = useShelfMove();
  const favoriteActions = useFavoriteActions();
  const room = useBottomRoom();
  const pager = useRef<PagerView>(null);
  const [filters, setFilters] = useState<ShelfFilters>(() => initialFilters(params));
  const [filtering, setFiltering] = useState(false);
  const [consolesOpen, setConsolesOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const section = sectionOf(filters);
  const index = SECTIONS.indexOf(section);
  const patch = (next: Partial<ShelfFilters>) => setFilters((current) => ({ ...current, ...next }));
  const openAdding = () => {
    shelf.start();
    setAdding(true);
  };
  const pick = (next: Section) => patch({ status: next === 'all' || next === 'favorites' ? null : next, favorites: next === 'favorites' });

  const counts = useMemo(() => {
    const totals = new Map<GameStatus, number>();
    for (const { status } of entries) totals.set(status, (totals.get(status) ?? 0) + 1);
    return totals;
  }, [entries]);
  const sectionCount = (value: Section) => (value === 'all' ? everything.length : value === 'favorites' ? favoriteIds.size : (counts.get(value) ?? 0));
  const active = activeShelfFilters(filters);
  const narrowed = active > 0 || !!filters.text.trim();
  const target = filters.status ?? 'want';
  const taken = useMemo(() => (filters.favorites ? favoriteIds : new Set(entries.filter((entry) => entry.status === target).map((entry) => entry.game.id))), [entries, favoriteIds, filters.favorites, target]);
  const addTitle = filters.favorites ? 'Adicionar favorito' : `Adicionar a ${GAME_STATUS_LABELS[target]}`;
  const clear = () => setFilters((current) => ({ ...EMPTY_SHELF_FILTERS, status: current.status, favorites: current.favorites, order: current.order }));

  const page = (value: Section, position: number) => {
    if (Math.abs(position - index) > 1)
      return <View key={value} />;
    const shown = value === section ? filters : { ...filters, status: value === 'all' || value === 'favorites' ? null : value, favorites: value === 'favorites' };
    const games = filterShelf(everything, shown, favoriteIds).map(shelfEntry);
    return (
      <ScrollView key={value} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room, gap: 16 }}>
        {shelves.data && (narrowed || shown.favorites) ? (
          <View className="min-h-9 flex-row items-center justify-between gap-3">
            <Text accessibilityLiveRegion="polite" className="tabular text-subhead text-label-2">
              {countGames(games.length)}
            </Text>
            {narrowed ? <Button variant="plain" size="sm" title="Limpar filtros" onPress={clear} /> : <Button variant="plain" size="sm" title="Organizar" disabled={!favorites.data?.length} onPress={() => setOrganizing(true)} />}
          </View>
        ) : null}
        {!shelves.data ? (
          shelves.error ? (
            <EmptyState icon="alert-circle" title="Não foi possível carregar" message={shelves.error.message} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void shelves.refetch()} />} />
          ) : (
            <CollectionSkeleton />
          )
        ) : games.length > 0 ? (
          <GameCollection entries={games.map((entry) => ({ ...entry, showStatus: !shown.status }))} signedIn={!!userId || isDemo} />
        ) : narrowed ? (
          <EmptyState icon="search-x" title="Nenhum jogo com esses filtros" />
        ) : (
          <EmptyState
            icon={shown.favorites ? 'heart' : 'gamepad-2'}
            title={shown.favorites ? 'Nenhum favorito ainda' : shown.status ? `Nada em ${GAME_STATUS_LABELS[shown.status]}` : 'Nenhum jogo ainda'}
            action={<Button variant="tinted" icon="plus" title="Adicionar jogo" onPress={openAdding} />}
          />
        )}
      </ScrollView>
    );
  };

  return (
    <View className="flex-1 bg-bg">
      <TopBar title="Jogos" back="/biblioteca" trailing={<IconButton icon="plus" label="Adicionar jogo" variant="tinted" onPress={openAdding} />} />
      <View className="gap-3 px-4 pt-2">
        <ChipRow label="Situação">
          {SECTIONS.map((value, position) => (
            <Chip
              key={value}
              role="tab"
              label={`${value === 'all' ? 'Todos' : value === 'favorites' ? 'Favoritos' : GAME_STATUS_LABELS[value]}${shelves.data ? `  ${sectionCount(value)}` : ''}`}
              selected={value === section}
              onPress={() => {
                pager.current?.setPage(position);
                pick(value);
              }}
            />
          ))}
        </ChipRow>
        <View className="flex-row items-center gap-2">
          <SearchField value={filters.text} onChangeText={(text) => patch({ text })} placeholder="Buscar" accessibilityLabel="Buscar nos meus jogos" className="flex-1" />
          <IconButton icon="list-filter" label={active ? `Filtros (${active})` : 'Filtros'} variant={active ? 'tinted' : 'gray'} onPress={() => setFiltering(true)} />
          <GameDisplayMenu sort={{ value: filters.order, options: ORDERS, onChange: (order) => patch({ order }) }} />
        </View>
      </View>
      <PagerView ref={pager} style={{ flex: 1 }} initialPage={index} onPageSelected={(event) => SECTIONS[event.nativeEvent.position] && pick(SECTIONS[event.nativeEvent.position])}>
        {SECTIONS.map(page)}
      </PagerView>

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
      <Sheet open={adding} onClose={() => setAdding(false)} title={addTitle} size="full">
        <GamePicker
          taken={taken}
          suggestions={filters.favorites ? undefined : []}
          onPick={(game) => (filters.favorites ? favoriteActions.setFavorite(game, true) : shelf.add(game, target))}
          onRemove={(game) => (filters.favorites ? favoriteActions.setFavorite(game, false) : shelf.takeBack(game))}
        />
      </Sheet>
    </View>
  );
}
