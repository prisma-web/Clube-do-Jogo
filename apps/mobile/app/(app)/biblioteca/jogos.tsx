import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import {
  EMPTY_SHELF_FILTERS,
  activeShelfFilters,
  filterShelf,
  isGameStatus,
  libraryEntries,
  shelfFacets,
  type FilterableShelfEntry,
  type LibraryEntry,
  type ShelfFilters,
} from '@clube-do-jogo/domain';
import { gamePlatformIds, platformCatalog } from '@clube-do-jogo/domain/catalog-taxonomy';
import { Chip } from '@/components/Chip';
import type { GameItem } from '@/components/GameCard';
import { GameCollection, GameViewToggle, useGameHandlers } from '@/components/GameCollection';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { SwipePanels } from '@/components/SwipeTabs';
import { gameStatusMeta } from '@/features/diary/status-meta';
import { LIBRARY_SECTIONS, chipScrollOffset, librarySections, type LibrarySection } from '@/features/library/library-sections-core';
import { ShelfFilterSheet } from '@/features/library/ShelfFilterSheet';
import { PlatformPicker } from '@/features/profile/PlatformPicker';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useSheetLayer } from '@/hooks/use-sheet-layer';
import { useApp } from '@/state/app-provider';
import { useFavorites, useShelves, type DiaryGame } from '@/state/diary-queries';
import { useUserPlatforms } from '@/state/profile-queries';
import { pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';

function filterableGame(game: DiaryGame & FilterableShelfEntry['game']) {
  return { ...game, platform_ids: gamePlatformIds(game) };
}

function sectionItems(section: LibrarySection, entries: ReadonlyArray<LibraryEntry<DiaryGame>>): GameItem[] {
  const mixed = section === 'all' || section === 'favorites';
  return entries.map(({ game, rating, status }) => ({ game, rating, status: mixed ? status : null }));
}

export default function LibraryGamesScreen() {
  const styles = useStyles();
  const { isDemo } = useApp();
  return (
    <Screen scroll={false} edges={[]} contentContainerStyle={styles.page}>
      <Stack.Screen options={{ title: 'Jogos' }} />
      {isDemo ? (
        <EmptyState icon="library-outline" title="Biblioteca indisponível na demonstração" description="Entre com uma conta para guardar seus jogos." />
      ) : <Games />}
    </Screen>
  );
}

function Games() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { situacao } = useLocalSearchParams<{ situacao?: string }>();
  const shelves = useShelves();
  const favorites = useFavorites();
  const owned = useUserPlatforms();
  const handlers = useGameHandlers();
  const { layer, open, close } = useSheetLayer<'filters' | 'platforms'>();
  const [filters, setFilters] = useState<ShelfFilters>(EMPTY_SHELF_FILTERS);
  const [section, setSection] = useState<LibrarySection>(isGameStatus(situacao) ? situacao : 'all');
  const change = useCallback((patch: Partial<ShelfFilters>) => setFilters(current => ({ ...current, ...patch })), []);
  const applied = useDeferredValue(filters);

  const entries = useMemo(
    () => libraryEntries(shelves.data ?? [], favorites.data ?? []).map(entry => ({ ...entry, game: filterableGame(entry.game) })),
    [favorites.data, shelves.data],
  );
  const favoriteIds = useMemo(() => new Set((favorites.data ?? []).map(({ game }) => game.id)), [favorites.data]);
  const matching = useMemo(() => filterShelf(entries, applied, favoriteIds), [applied, entries, favoriteIds]);
  const sections = useMemo(() => librarySections(matching, favoriteIds), [favoriteIds, matching]);

  const facets = useMemo(() => shelfFacets(entries), [entries]);
  const platforms = useMemo(() => {
    const mine = (owned.data ?? []).map(({ igdb_platform_id: id, name }) => ({ id, name }));
    const mineIds = new Set(mine.map(({ id }) => id));
    const others = platformCatalog.filter(({ id }) => facets.platformIds.includes(id) && !mineIds.has(id)).map(({ id, name }) => ({ id, name }));
    return [...mine, ...others];
  }, [facets.platformIds, owned.data]);

  const loading = useLoadingHold(shelves.isLoading || favorites.isLoading);
  if (loading.hold) return <LoadingState label="Carregando jogos…" visible={loading.visible} />;
  if (shelves.isError && !shelves.data) return <ErrorState message={shelves.error.message} onRetry={() => void shelves.refetch()} />;

  const active = activeShelfFilters(filters);
  return (
    <View style={styles.flex}>
      <View style={styles.tools}>
        <View style={styles.search}>
          <Ionicons name="search" size={16} color={colors.zinc500} />
          <TextInput
            value={filters.text}
            onChangeText={text => change({ text })}
            placeholder="Buscar nos meus jogos"
            placeholderTextColor={colors.zinc600}
            style={styles.input}
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Buscar nos meus jogos"
          />
        </View>
        <Pressable
          onPress={() => open('filters')}
          accessibilityRole="button"
          accessibilityLabel={active ? `Filtros, ${active} em uso` : 'Filtros'}
          style={pressedStyle(styles.filterButton)}
        >
          <Ionicons name="options-outline" size={22} color={active ? colors.violet300 : colors.zinc300} />
          {active ? <Text style={styles.filterCount}>{active}</Text> : null}
        </Pressable>
        <GameViewToggle />
      </View>
      <SectionChips section={section} sections={sections} onChange={setSection} />
      <SwipePanels fill tabs={LIBRARY_SECTIONS} value={section} onChange={setSection}>
        {tab => (
          <GameCollection
            key={JSON.stringify(applied)}
            {...handlers}
            items={sectionItems(tab, sections[tab])}
            refreshing={shelves.isRefetching}
            onRefresh={() => void Promise.all([shelves.refetch(), favorites.refetch()])}
            ListEmptyComponent={active || filters.text || tab !== 'all'
              ? <EmptyState icon="search-outline" title="Nenhum jogo com esses filtros" />
              : <EmptyState icon="library-outline" title="Nenhum jogo na biblioteca" description="Busque um jogo e escolha uma situação para guardar aqui." />}
          />
        )}
      </SwipePanels>
      <ShelfFilterSheet
        visible={layer === 'filters'}
        filters={filters}
        onChange={change}
        platforms={platforms}
        genres={facets.genres}
        years={facets.years}
        total={sections[section].length}
        onEditPlatforms={() => open('platforms')}
        onClose={close}
      />
      <PlatformPicker visible={layer === 'platforms'} onClose={() => open('filters')} />
    </View>
  );
}

function SectionChips({ section, sections, onChange }: {
  section: LibrarySection;
  sections: Record<LibrarySection, readonly unknown[]>;
  onChange: (section: LibrarySection) => void;
}) {
  const styles = useStyles();
  const meta = gameStatusMeta(useThemeColors());
  const { width } = useWindowDimensions();
  const bar = useRef<ScrollViewInstance>(null);
  const places = useRef(new Map<LibrarySection, { x: number; width: number }>());
  const reveal = useCallback((animated: boolean) => {
    const chip = places.current.get(section);
    if (chip) bar.current?.scrollTo({ x: chipScrollOffset(chip, width), animated });
  }, [section, width]);
  useEffect(() => reveal(true), [reveal]);
  const chip = (value: LibrarySection) => {
    if (value === 'all') return { label: 'Todos' };
    if (value === 'favorites') return { label: 'Favoritos', icon: 'heart' as const };
    return { label: meta[value].label, icon: meta[value].icon };
  };
  return (
    <ScrollView
      ref={bar}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => reveal(false)}
      style={styles.chipBar}
      contentContainerStyle={styles.chips}
    >
      {LIBRARY_SECTIONS.map(value => {
        const { label, icon } = chip(value);
        return (
          <View key={value} onLayout={({ nativeEvent: { layout } }) => places.current.set(value, layout)}>
            <Chip label={`${label} ${sections[value].length}`} icon={icon} selected={section === value} onPress={() => onChange(value)} />
          </View>
        );
      })}
    </ScrollView>
  );
}

const useStyles = themedStyles(colors => ({
  page: { paddingHorizontal: 0, paddingTop: 0 },
  flex: { flex: 1 },
  tools: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.lg, paddingRight: spacing.sm, paddingTop: spacing.xs },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 44, borderRadius: radii.full, paddingHorizontal: spacing.md, backgroundColor: colors.surfaceDeep },
  input: { flex: 1, color: colors.foreground, fontSize: 15, paddingVertical: 0 },
  filterButton: { minWidth: 44, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, marginLeft: spacing.xs },
  filterCount: { fontSize: 13, fontWeight: '800', color: colors.violet300 },
  chipBar: { flexGrow: 0, marginVertical: spacing.xs },
  chips: { paddingHorizontal: spacing.lg, paddingVertical: 5, gap: spacing.sm, alignItems: 'center' },
}));
