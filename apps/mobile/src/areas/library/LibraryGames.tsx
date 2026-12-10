import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useFavoriteActions, useLibrary, useMyPlatforms } from '@clube-do-jogo/client';
import type { DiaryGame } from '@clube-do-jogo/data';
import {
  activeShelfFilters,
  countGames,
  libraryLabels,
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
import { Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { ListRow, ListSection } from '@/ui/list';
import { SearchField } from '@/ui/fields';
import { Stars } from '@/ui/rating';
import { RowSelect } from '@/ui/select';
import { useTabState } from '@/ui/screen';
import { Chip, ChipRow } from '@/ui/controls';
import { Sheet } from '@/ui/sheet';
import { GamePicker } from './GamePicker';
import { OrganizeFavorites } from './OrganizeFavorites';
import { useShelfMove } from './use-shelf-move';

type Section = GameStatus | 'all' | 'favorites';
const SECTIONS: readonly Section[] = ['all', ...GAME_STATUSES, 'favorites'];
type Narrowing = Omit<ShelfFilters, 'status' | 'favorites'>;
const ORDERS = Object.entries(SHELF_ORDER_LABELS) as Array<[ShelfOrder, string]>;
const platformNames = new Map<number, string>(platformCatalog.map((item) => [item.id, item.name]));

function sectionOf(params: Record<string, string | undefined>): Section {
  return params.favoritos === '1' ? 'favorites' : (GAME_STATUSES.find((status) => status === params.status) ?? 'all');
}

function shelfTarget(params: Record<string, string | undefined>): { favorites: boolean; status: GameStatus } {
  const section = sectionOf(params);
  return { favorites: section === 'favorites', status: section === 'all' || section === 'favorites' ? 'want' : section };
}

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

export function LibraryGames({ onAdd }: { onAdd: () => void }) {
  const params = useLocalSearchParams<Record<string, string>>();
  const { userId, isDemo } = useApp();
  const { shelves, favorites, entries, everything, favoriteIds } = useLibrary();
  const [narrowing, setNarrowing] = useTabState<Narrowing>('filters', initialNarrowing(params));
  const [filtering, setFiltering] = useState(false);
  const [consolesOpen, setConsolesOpen] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const section = sectionOf(params);
  const filters: ShelfFilters = { ...narrowing, status: section === 'all' || section === 'favorites' ? null : section, favorites: section === 'favorites' };
  const patch = (next: Partial<Narrowing>) => setNarrowing({ ...narrowing, ...next });
  const pick = (next: Section) => router.setParams({ status: next === 'all' || next === 'favorites' ? undefined : next, favoritos: next === 'favorites' ? '1' : undefined });

  const counts = useMemo(() => {
    const totals = new Map<GameStatus, number>();
    for (const { status } of entries) totals.set(status, (totals.get(status) ?? 0) + 1);
    return totals;
  }, [entries]);
  const sectionCount = (value: Section) => (value === 'all' ? everything.length : value === 'favorites' ? favoriteIds.size : (counts.get(value) ?? 0));
  const sectionName = (value: Section) => (value === 'all' ? libraryLabels.all : value === 'favorites' ? libraryLabels.favorites : GAME_STATUS_LABELS[value]);
  const active = activeShelfFilters(filters);
  const narrowed = active > 0 || !!filters.text.trim();
  const clear = () => setNarrowing({ ...initialNarrowing({}), order: narrowing.order });
  const games = filterShelf(everything, filters, favoriteIds).map(shelfEntry);

  return (
    <>
      <View className="gap-3">
        <ChipRow label={libraryLabels.status}>
          {SECTIONS.map((value) => (
            <Chip key={value} role="radio" label={`${sectionName(value)}${shelves.data ? `  ${sectionCount(value)}` : ''}`} selected={value === section} onPress={() => pick(value)} />
          ))}
        </ChipRow>
        <View className="flex-row items-center gap-2">
          <SearchField value={filters.text} onChangeText={(text) => patch({ text })} placeholder="Buscar" accessibilityLabel="Buscar nos meus jogos" className="flex-1" />
          <IconButton icon="list-filter" label={active ? `Filtros (${active})` : 'Filtros'} variant={active ? 'tinted' : 'gray'} onPress={() => setFiltering(true)} />
          <GameDisplayMenu sort={{ value: filters.order, options: ORDERS, onChange: (order) => patch({ order }) }} />
        </View>
      </View>
      <View className="gap-4">
        {shelves.data && (narrowed || filters.favorites) ? (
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
          <GameCollection entries={games.map((entry) => ({ ...entry, showStatus: !filters.status }))} signedIn={!!userId || isDemo} />
        ) : narrowed ? (
          <EmptyState icon="search-x" title="Nenhum jogo com esses filtros" />
        ) : (
          <EmptyState
            icon={filters.favorites ? 'heart' : 'gamepad-2'}
            title={filters.favorites ? 'Nenhum favorito ainda' : filters.status ? `Nada em ${GAME_STATUS_LABELS[filters.status]}` : 'Nenhum jogo ainda'}
            action={<Button variant="tinted" icon="plus" title={libraryLabels.add.jogos} onPress={onAdd} />}
          />
        )}
      </View>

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

export function AddToShelfSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const params = useLocalSearchParams<Record<string, string>>();
  const { entries, favoriteIds } = useLibrary();
  const shelf = useShelfMove();
  const favoriteActions = useFavoriteActions();
  const target = shelfTarget(params);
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
