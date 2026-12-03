import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View, type FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/Screen';
import { AppHeader } from '@/components/AppHeader';
import { Chip } from '@/components/Chip';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import type { GameItem } from '@/components/GameCard';
import { GameCollection, GameViewToggle, useGameHandlers } from '@/components/GameCollection';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useShelves } from '@/state/diary-queries';
import { useDiscoveryPages, type DiscoveryFilters } from '@/state/library-queries';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { usePersistentState } from '@/hooks/use-persistent-state';
import { useSectionTab } from '@/hooks/use-section-tab';
import { useTabScrollToTop } from '@/hooks/use-tab-scroll-to-top';
import { themedStyles, useThemeColors, radii, spacing, typography, pressedStyle } from '@/theme';
import { discoverSourceLabels, type DiscoverSource, type GameStatus } from '@clube-do-jogo/domain';
import { useGotyBadgeClearance } from '@/features/goty/GotyFloatingBadge';

const sources: Array<{ value: DiscoverSource; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { value: 'recent', label: discoverSourceLabels.recent, icon: 'disc-outline' },
  { value: 'rated', label: discoverSourceLabels.rated, icon: 'star-outline' },
  { value: 'anticipated', label: discoverSourceLabels.anticipated, icon: 'time-outline' },
];

const genres: Array<[number | null, string]> = [
  [null, 'Todos'],
  [12, 'RPG'],
  [31, 'Aventura'],
  [32, 'Indie'],
  [8, 'Plataforma'],
  [9, 'Puzzle'],
  [15, 'Estratégia'],
  [5, 'Tiro'],
];

const platforms: Array<[number | null, string]> = [
  [null, 'Todas'],
  [6, 'PC'],
  [167, 'PlayStation 5'],
  [169, 'Xbox Series'],
  [130, 'Nintendo Switch'],
];

export default function DiscoverScreen() {
  const colors = useThemeColors();
  const badgeClearance = useGotyBadgeClearance();
  const styles = useStyles();
  const [source, setSource] = useSectionTab<DiscoverSource>('recent');
  const [genre, setGenre, genreStatus] = usePersistentState<number | null>('clube-do-jogo:mobile:discover-genre', null);
  const [platform, setPlatform, platformStatus] = usePersistentState<number | null>('clube-do-jogo:mobile:discover-platform', null);
  const [yearDraft, setYearDraft, yearStatus] = usePersistentState<string>('clube-do-jogo:mobile:discover-year', '');
  const [draftSearch, setDraftSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const search = useDebouncedValue(draftSearch.trim(), 350);

  const year = useMemo(() => {
    const parsed = Number(yearDraft.trim());
    return yearDraft.trim() && Number.isFinite(parsed) ? parsed : undefined;
  }, [yearDraft]);

  const filters = useMemo<DiscoveryFilters>(() => ({
    search: search || undefined,
    genre: genre ?? undefined,
    platform: platform ?? undefined,
    year,
  }), [search, genre, platform, year]);

  const hydrated = genreStatus.hydrated && platformStatus.hydrated && yearStatus.hydrated;
  const discoverQuery = useDiscoveryPages(source, filters, { enabled: hydrated });
  const shelves = useShelves();
  const handlers = useGameHandlers();

  const statuses = useMemo(
    () => new Map<string, GameStatus>((shelves.data ?? []).map(entry => [entry.game.id, entry.status])),
    [shelves.data],
  );
  const listRef = useTabScrollToTop<FlatList<GameItem>>();
  const items = useMemo<GameItem[]>(() => discoverQuery.data?.pages.flatMap(page => page.items.map(({ game }) => ({
    game,
    status: statuses.get(game.id) ?? null,
    rating: game.average_rating != null ? game.average_rating / 10 : null,
  }))) ?? [], [discoverQuery.data, statuses]);
  const activeFilterCount = [genre, platform, year].filter(value => value !== null && value !== undefined).length;

  function loadMore() {
    if (discoverQuery.hasNextPage && !discoverQuery.isFetchingNextPage && !discoverQuery.isError) {
      void discoverQuery.fetchNextPage();
    }
  }

  function retryNextPage() {
    if (!discoverQuery.isFetchingNextPage) void discoverQuery.fetchNextPage();
  }

  function clearFilters() {
    setGenre(null);
    setPlatform(null);
    setYearDraft('');
  }

  return (
    <Screen scroll={false} contentContainerStyle={styles.noPad}>
      {hydrated ? (
        <GameCollection
          {...handlers}
          listRef={listRef}
          items={items}
          contentContainerStyle={[styles.list, { paddingBottom: Math.max(spacing.xxxl, badgeClearance) }]}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          refreshing={discoverQuery.isRefetching && !discoverQuery.isFetchingNextPage}
          onRefresh={() => discoverQuery.refetch()}
          ListHeaderComponent={
            <View>
              <AppHeader title="Explorar" />

              <View style={styles.searchRow}>
                <View style={styles.searchField}>
                  <Ionicons name="search" size={16} color={colors.zinc600} />
                  <TextInput
                    value={draftSearch}
                    onChangeText={setDraftSearch}
                    placeholder="Buscar jogos"
                    placeholderTextColor={colors.zinc600}
                    style={styles.searchInput}
                    accessibilityLabel="Buscar jogos"
                  />
                </View>
                <Pressable
                  onPress={() => setFiltersOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Filtros"
                  style={pressedStyle(styles.filterButton)}
                >
                  <Ionicons name="filter" size={16} color={colors.zinc300} />
                  {activeFilterCount > 0 ? (
                    <View style={styles.filterBadge}>
                      <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
                    </View>
                  ) : null}
                </Pressable>
                <GameViewToggle />
              </View>

              <View style={styles.chipsRow}>
                {sources.map(item => (
                  <Chip key={item.value} label={item.label} icon={item.icon} selected={source === item.value} onPress={() => setSource(item.value)} />
                ))}
              </View>

            </View>
          }
          ListEmptyComponent={
            discoverQuery.isLoading ? (
              <LoadingState label="Carregando jogos…" />
            ) : discoverQuery.isError ? (
              <ErrorState message={discoverQuery.error.message} onRetry={() => discoverQuery.refetch()} />
            ) : (
              <EmptyState icon="search-outline" title="Nenhum jogo encontrado" description="Tente outra busca ou categoria." />
            )
          }
          ListFooterComponent={
            items.length > 0 ? (
              discoverQuery.isFetchingNextPage ? (
                <LoadingState label="Carregando mais jogos…" />
              ) : discoverQuery.isError ? (
                <ErrorState message={discoverQuery.error.message} onRetry={retryNextPage} />
              ) : null
            ) : null
          }
        />
      ) : null}

      <Sheet visible={filtersOpen} title="Filtros" onClose={() => setFiltersOpen(false)}>
        <SheetScrollView contentContainerStyle={styles.filterBody}>
          <Text style={styles.filterLabel}>Gênero</Text>
          <View style={styles.filterOptions}>
            {genres.map(([value, label]) => (
              <Chip key={label} label={label} selected={genre === value} onPress={() => setGenre(value)} />
            ))}
          </View>

          <Text style={styles.filterLabel}>Plataforma</Text>
          <View style={styles.filterOptions}>
            {platforms.map(([value, label]) => (
              <Chip key={label} label={label} selected={platform === value} onPress={() => setPlatform(value)} />
            ))}
          </View>

          <Text style={styles.filterLabel}>Ano</Text>
          <TextInput
            value={yearDraft}
            onChangeText={setYearDraft}
            placeholder="Todos"
            placeholderTextColor={colors.zinc600}
            keyboardType="number-pad"
            style={styles.yearInput}
            accessibilityLabel="Ano de lançamento"
          />

          {activeFilterCount > 0 ? (
            <Pressable onPress={clearFilters} accessibilityRole="button" accessibilityLabel="Limpar filtros" style={pressedStyle(styles.clearButton)}>
              <Text style={styles.clearButtonLabel}>Limpar filtros</Text>
            </Pressable>
          ) : null}
        </SheetScrollView>
      </Sheet>
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  noPad: { paddingHorizontal: 0, paddingTop: 0 },
  list: { paddingTop: spacing.lg },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  searchField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: spacing.md,
  },
  searchInput: { flex: 1, color: colors.foreground, fontSize: 14 },
  filterButton: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: radii.full,
    backgroundColor: colors.violet500,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  filterBadgeText: { fontSize: 9, fontWeight: '900', color: colors.primaryOn },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  filterBody: { padding: spacing.lg, gap: spacing.sm },
  filterLabel: { ...typography.small, color: colors.zinc400, fontWeight: '800', marginTop: spacing.sm },
  filterOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  yearInput: {
    height: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceDeep,
    color: colors.foreground,
    paddingHorizontal: spacing.md,
    fontSize: 14,
  },
  clearButton: { height: 44, borderRadius: radii.md, backgroundColor: colors.surfaceSoft, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm },
  clearButtonLabel: { fontSize: 12, fontWeight: '800', color: colors.zinc400 },
}));
