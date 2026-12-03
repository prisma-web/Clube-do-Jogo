import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Screen } from '@/components/Screen';
import { AppHeader } from '@/components/AppHeader';
import { Chip } from '@/components/Chip';
import { Sheet } from '@/components/Sheet';
import { GameListRow } from '@/components/GameListRow';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useShelves } from '@/state/diary-queries';
import { useGameActions } from '@/features/diary/GameActions';
import { GamePoster } from '@/features/diary/GamePoster';
import { gameStatusMeta } from '@/features/diary/status-meta';
import { useDiscoveryPages, type DiscoveryFilters } from '@/state/library-queries';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { usePersistentState } from '@/hooks/use-persistent-state';
import { useTabScrollToTop } from '@/hooks/use-tab-scroll-to-top';
import { themedStyles, useThemeColors, radii, spacing, typography, pressedStyle } from '@/theme';
import { discoverSourceLabels, type DiscoverItem, type DiscoverSource, type GameStatus } from '@clube-do-jogo/domain';
import { useGotyBadgeClearance } from '@/features/goty/GotyFloatingBadge';

const sources: Array<{ value: DiscoverSource; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { value: 'popular', label: discoverSourceLabels.popular, icon: 'flame-outline' },
  { value: 'rated', label: discoverSourceLabels.rated, icon: 'star-outline' },
  { value: 'recent', label: discoverSourceLabels.recent, icon: 'sparkles-outline' },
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
  const router = useRouter();
  const [source, setSource, sourceStatus] = usePersistentState<DiscoverSource>('clube-do-jogo:mobile:discover-source', 'popular');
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

  const [view, setView, viewStatus] = usePersistentState<'grid' | 'list'>('clube-do-jogo:mobile:discover-view', 'grid');
  const hydrated = sourceStatus.hydrated && genreStatus.hydrated && platformStatus.hydrated && yearStatus.hydrated && viewStatus.hydrated;
  const discoverQuery = useDiscoveryPages(source, filters, { enabled: hydrated });
  const shelves = useShelves();
  const actions = useGameActions();
  const { width } = useWindowDimensions();
  const cardWidth = (Math.min(width, 640) - spacing.lg * 2 - spacing.md) / 2;
  const statusMeta = gameStatusMeta(colors);

  const statuses = useMemo(
    () => new Map<string, GameStatus>((shelves.data ?? []).map(entry => [entry.game.id, entry.status])),
    [shelves.data],
  );
  const listRef = useTabScrollToTop<FlatList<DiscoverItem>>();
  const items = useMemo(() => discoverQuery.data?.pages.flatMap(page => page.items) ?? [], [discoverQuery.data]);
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
    <Screen scroll={false}>
      {hydrated ? (
        <FlatList
          key={view}
          ref={listRef}
          style={styles.flatList}
          data={items}
          numColumns={view === 'grid' ? 2 : 1}
          columnWrapperStyle={view === 'grid' ? styles.gridRow : undefined}
          keyExtractor={(item: DiscoverItem) => item.game.id}
          renderItem={({ item }) => {
            const status = statuses.get(item.game.id) ?? null;
            if (view === 'grid') {
              return (
                <View style={{ width: cardWidth }}>
                  <GamePoster game={item.game} status={status} caption />
                  {item.game.release_year ? <Text style={styles.year}>{item.game.release_year}</Text> : null}
                </View>
              );
            }
            return (
              <GameListRow
                game={item.game}
                onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: item.game.id } })}
                onLongPress={() => actions.openMenu(item.game)}
                subtitle={status ? <Text style={[styles.statusText, { color: statusMeta[status].color }]}>{statusMeta[status].label}</Text> : null}
                action={
                  <Pressable
                    onPress={() => actions.openMenu(item.game)}
                    accessibilityRole="button"
                    accessibilityLabel={`Ações de ${item.game.title}`}
                    hitSlop={8}
                    style={pressedStyle(styles.addButton)}
                  >
                    <Ionicons name="ellipsis-horizontal" size={16} color={colors.zinc300} />
                  </Pressable>
                }
              />
            );
          }}
          contentContainerStyle={[styles.list, { paddingBottom: Math.max(spacing.xxxl, badgeClearance) }]}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          refreshing={discoverQuery.isRefetching && !discoverQuery.isFetchingNextPage}
          onRefresh={() => discoverQuery.refetch()}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <View>
              <AppHeader
                title="Explorar"
                right={
                  <Pressable
                    onPress={() => setView(view === 'grid' ? 'list' : 'grid')}
                    accessibilityRole="button"
                    accessibilityLabel={view === 'grid' ? 'Ver em lista' : 'Ver em grade'}
                    hitSlop={8}
                    style={pressedStyle(styles.filterButton)}
                  >
                    <Ionicons name={view === 'grid' ? 'list' : 'grid-outline'} size={18} color={colors.zinc300} />
                  </Pressable>
                }
              />
  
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
              </View>
  
              <View style={styles.chipsRow}>
                {sources.map(item => (
                  <Chip key={item.value} label={item.label} icon={item.icon} selected={source === item.value} onPress={() => setSource(item.value)} />
                ))}
              </View>
  
              <Text style={styles.count}>{items.length} {items.length === 1 ? 'jogo' : 'jogos'}</Text>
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
        <View style={styles.filterBody}>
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
        </View>
      </Sheet>
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  flatList: { flex: 1 },
  list: { paddingBottom: spacing.xxxl, gap: spacing.md },
  gridRow: { gap: spacing.md },
  year: { fontSize: 12, color: colors.zinc500, paddingHorizontal: 2, marginTop: 2 },
  statusText: { fontSize: 12, fontWeight: '700' },
  searchRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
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
  count: { ...typography.tiny, color: colors.zinc600, marginBottom: spacing.md },
  addButton: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(139,92,246,0.15)',
  },
  addButtonDone: { backgroundColor: 'rgba(16,185,129,0.15)' },
  formError: { color: colors.red300, fontSize: 11, fontWeight: '600', paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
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
