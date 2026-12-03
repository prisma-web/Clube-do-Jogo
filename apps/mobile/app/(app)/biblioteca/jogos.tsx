import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import {
  EMPTY_SHELF_FILTERS,
  GAME_STATUSES,
  activeShelfFilters,
  filterShelf,
  isGameStatus,
  shelfFacets,
  shelvesByStatus,
  type ShelfFilters,
} from '@clube-do-jogo/domain';
import { gamePlatformIds, platformCatalog } from '@clube-do-jogo/domain/catalog-taxonomy';
import { Chip } from '@/components/Chip';
import type { GameItem } from '@/components/GameCard';
import { GameCollection, GameViewToggle, useGameHandlers } from '@/components/GameCollection';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { gameStatusMeta } from '@/features/diary/status-meta';
import { ShelfFilterSheet } from '@/features/library/ShelfFilterSheet';
import { PlatformPicker } from '@/features/profile/PlatformPicker';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useSheetLayer } from '@/hooks/use-sheet-layer';
import { useApp } from '@/state/app-provider';
import { useFavorites, useShelfGameFacts, useShelves } from '@/state/diary-queries';
import { useUserPlatforms } from '@/state/profile-queries';
import { pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';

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
  const facts = useShelfGameFacts();
  const favorites = useFavorites();
  const owned = useUserPlatforms();
  const handlers = useGameHandlers();
  const { layer, open, close } = useSheetLayer<'filters' | 'platforms'>();
  const [filters, setFilters] = useState<ShelfFilters>(() => ({ ...EMPTY_SHELF_FILTERS, status: isGameStatus(situacao) ? situacao : null }));
  const change = useCallback((patch: Partial<ShelfFilters>) => setFilters(current => ({ ...current, ...patch })), []);
  const applied = useDeferredValue(filters);
  const meta = gameStatusMeta(colors);

  const entries = useMemo(() => (shelves.data ?? []).map(entry => {
    const extra = facts.data?.[entry.game.id];
    return {
      ...entry,
      onShelf: true,
      game: { ...entry.game, genres: extra?.genres, platform_ids: gamePlatformIds({ platforms: entry.game.platforms, platform_ids: extra?.platform_ids }) },
    };
  }), [facts.data, shelves.data]);

  const favoriteIds = useMemo(() => new Set((favorites.data ?? []).map(({ game }) => game.id)), [favorites.data]);

  const favoritesOffShelf = useMemo(() => {
    const shelved = new Set(entries.map(({ game }) => game.id));
    return (favorites.data ?? []).filter(({ game }) => !shelved.has(game.id)).map(({ game, created_at }) => ({
      game: { ...game, genres: null, platform_ids: gamePlatformIds(game) },
      status: 'want' as const,
      updated_at: created_at,
      rating: null,
      liked: false,
      onShelf: false,
    }));
  }, [entries, favorites.data]);

  const matching = useMemo(
    () => filterShelf(applied.favorites ? [...entries, ...favoritesOffShelf] : entries, { ...applied, status: null }, favoriteIds),
    [applied, entries, favoriteIds, favoritesOffShelf],
  );
  const byStatus = useMemo(() => shelvesByStatus(matching.filter(entry => entry.onShelf)), [matching]);
  const items = useMemo<GameItem[]>(
    () => (applied.status ? byStatus[applied.status] : matching).map(({ game, rating, liked, status, onShelf }) => ({
      game,
      rating,
      liked,
      status: applied.status || !onShelf ? null : status,
    })),
    [applied.status, byStatus, matching],
  );

  const facets = useMemo(() => shelfFacets(entries), [entries]);
  const platforms = useMemo(() => {
    const mine = (owned.data ?? []).map(({ igdb_platform_id: id, name }) => ({ id, name }));
    const mineIds = new Set(mine.map(({ id }) => id));
    const others = platformCatalog.filter(({ id }) => facets.platformIds.includes(id) && !mineIds.has(id)).map(({ id, name }) => ({ id, name }));
    return [...mine, ...others];
  }, [facets.platformIds, owned.data]);

  const loading = useLoadingHold(shelves.isLoading);
  if (loading.hold) return <LoadingState label="Carregando jogos…" visible={loading.visible} />;
  if (shelves.isError && !shelves.data) return <ErrorState message={shelves.error.message} onRetry={() => void shelves.refetch()} />;

  const active = activeShelfFilters(filters);
  const filtered = Boolean(active || filters.status || filters.favorites || filters.text);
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.chipBar} contentContainerStyle={styles.chips}>
        <Chip label={`Todos ${matching.length}`} selected={!filters.status} onPress={() => change({ status: null })} />
        <Chip label={`Favoritos ${favoriteIds.size}`} icon="heart" selected={filters.favorites} onPress={() => change({ favorites: !filters.favorites })} />
        {GAME_STATUSES.map(status => (
          <Chip
            key={status}
            icon={meta[status].icon}
            label={`${meta[status].label} ${byStatus[status].length}`}
            selected={filters.status === status}
            onPress={() => change({ status: filters.status === status ? null : status })}
          />
        ))}
      </ScrollView>
      <GameCollection
        {...handlers}
        items={items}
        refreshing={shelves.isRefetching}
        onRefresh={() => void Promise.all([shelves.refetch(), facts.refetch(), favorites.refetch()])}
        ListEmptyComponent={filtered
          ? <EmptyState icon="search-outline" title="Nenhum jogo com esses filtros" />
          : <EmptyState icon="library-outline" title="Nenhum jogo na biblioteca" description="Busque um jogo e escolha uma situação para guardar aqui." />}
      />
      <ShelfFilterSheet
        visible={layer === 'filters'}
        filters={filters}
        onChange={change}
        platforms={platforms}
        genres={facets.genres}
        years={facets.years}
        total={items.length}
        onEditPlatforms={() => open('platforms')}
        onClose={close}
      />
      <PlatformPicker visible={layer === 'platforms'} onClose={() => open('filters')} />
    </View>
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
