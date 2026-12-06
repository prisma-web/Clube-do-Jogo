import { useEffect, useMemo, type ComponentProps, type ReactNode } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View, type ListRenderItem, type ScrollViewInstance } from 'react-native';
import { ScrollView as SidewaysScrollView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import type { UseInfiniteQueryResult } from '@tanstack/react-query';
import type { ListSort } from '@clube-do-jogo/data';
import { PEOPLE_SUGGESTIONS, type CatalogDiscoverSource, type CommunityList, type CommunityPerson, type Game, type GameStatus } from '@clube-do-jogo/domain';
import { Button } from '@/components/Button';
import type { GameItem } from '@/components/GameCard';
import { GameCollection, GamePreview, GameViewToggle, useGameHandlers } from '@/components/GameCollection';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { useScrollBottomSpace } from '@/hooks/use-scroll-bottom-space';
import { useTabScrollToTop } from '@/hooks/use-tab-scroll-to-top';
import { useShelves } from '@/state/diary-queries';
import { useDiscoveryPages } from '@/state/library-queries';
import { useListSearch, usePeopleSearch, useSearchOverview, useSuggestedPeople } from '@/state/search-queries';
import { pressedStyle, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { FilterMenu } from './FilterMenu';
import { CommunityListRow, PersonRow } from './SearchRows';
import { GAME_ORDERS, GENRE_OPTIONS, LIST_ORDERS, NO_FILTERS, PLATFORM_OPTIONS, YEAR_OPTIONS, type CatalogFilters, type SearchKind } from './search-filters';

type FilterProps = { filters: CatalogFilters; onFilters: (filters: CatalogFilters) => void };
type OpenKind = (kind: SearchKind) => void;

const scrolling = { keyboardShouldPersistTaps: 'handled', keyboardDismissMode: 'on-drag' } as const;

function KeyboardSpace() {
  const { height } = useKeyboardHeight();
  const style = useAnimatedStyle(() => ({ height: height.get() }));
  return <Animated.View style={style} />;
}

function useResultsList<T>(search: string) {
  const listRef = useTabScrollToTop<FlatList<T>>();
  useEffect(() => listRef.current?.scrollToOffset({ offset: 0, animated: false }), [listRef, search]);
  return listRef;
}

function useGameItems(games: readonly Game[]): GameItem[] {
  const shelves = useShelves();
  return useMemo(() => {
    const statuses = new Map<string, GameStatus>((shelves.data ?? []).map(entry => [entry.game.id, entry.status]));
    return games.map(game => ({
      game,
      status: statuses.get(game.id) ?? null,
      rating: game.average_rating != null ? game.average_rating / 10 : null,
    }));
  }, [games, shelves.data]);
}

function FilterRow({ children, end }: { children: ReactNode; end?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.filterRow}>
      <SidewaysScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.filterScroll} contentContainerStyle={styles.filters}>
        {children}
      </SidewaysScrollView>
      {end}
    </View>
  );
}

function GenreAndYear({ filters, onFilters }: FilterProps) {
  return (
    <>
      <FilterMenu title="Gênero" options={GENRE_OPTIONS} value={filters.genre} onChange={genre => onFilters({ ...filters, genre })} />
      <FilterMenu title="Ano" options={YEAR_OPTIONS} value={filters.year} onChange={year => onFilters({ ...filters, year })} />
    </>
  );
}

function PageEnd({ query, label }: { query: Pick<UseInfiniteQueryResult, 'isFetchingNextPage' | 'isFetchNextPageError' | 'error' | 'fetchNextPage'>; label: string }) {
  if (query.isFetchingNextPage) return <LoadingState label={label} />;
  if (query.isFetchNextPageError && query.error) return <ErrorState message={query.error.message} onRetry={() => void query.fetchNextPage()} />;
  return null;
}

function loadMore(query: Pick<UseInfiniteQueryResult, 'hasNextPage' | 'isFetching' | 'isError' | 'fetchNextPage'>) {
  if (query.hasNextPage && !query.isFetching && !query.isError) void query.fetchNextPage();
}

function OtherKinds({ search, onKind }: { search: string; onKind: OpenKind }) {
  const styles = useStyles();
  const lists = useListSearch({ search });
  const people = usePeopleSearch({ search });
  return (
    <View style={styles.others}>
      {lists.data?.length ? <Button variant="secondary" label={`Ver listas com “${search}”`} onPress={() => onKind('listas')} /> : null}
      {people.data?.length ? <Button variant="secondary" label={`Ver pessoas com “${search}”`} onPress={() => onKind('pessoas')} /> : null}
    </View>
  );
}

function NothingFound({ title, filters, onFilters, children }: Partial<FilterProps> & { title: string; children?: ReactNode }) {
  const filtered = Boolean(filters && (filters.genre ?? filters.platform ?? filters.year));
  return (
    <View>
      <EmptyState icon="search-outline" title={title} description={filtered ? 'Tente com menos filtros.' : undefined} />
      {filtered && onFilters ? <Button variant="ghost" label="Limpar filtros" onPress={() => onFilters(NO_FILTERS)} /> : null}
      {children}
    </View>
  );
}

export function GamesPanel({ search, order, onOrder, filters, onFilters, onKind }: FilterProps & {
  search: string;
  order: CatalogDiscoverSource;
  onOrder: (order: CatalogDiscoverSource) => void;
  onKind: OpenKind;
}) {
  const listRef = useResultsList<GameItem>(search);
  const handlers = useGameHandlers();
  const query = useDiscoveryPages(order, {
    search: search || undefined,
    genre: filters.genre ?? undefined,
    platform: filters.platform ?? undefined,
    year: filters.year ?? undefined,
  });
  const games = useMemo(() => query.data?.pages.flatMap(page => page.items.map(({ game }) => game)) ?? [], [query.data]);
  const items = useGameItems(games);
  return (
    <GameCollection
      {...handlers}
      {...scrolling}
      listRef={listRef}
      items={items}
      onEndReached={() => loadMore(query)}
      onEndReachedThreshold={0.4}
      refreshing={query.isRefetching && !query.isFetchingNextPage}
      onRefresh={() => void query.refetch()}
      ListHeaderComponent={
        <FilterRow end={<GameViewToggle />}>
          <FilterMenu title="Console" options={PLATFORM_OPTIONS} value={filters.platform} onChange={platform => onFilters({ ...filters, platform })} />
          <GenreAndYear filters={filters} onFilters={onFilters} />
          <FilterMenu title="Ordem" options={GAME_ORDERS} value={order} onChange={onOrder} />
        </FilterRow>
      }
      ListEmptyComponent={
        query.isPending ? <LoadingState label="Carregando jogos…" />
          : query.isError ? <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
            : (
              <NothingFound title="Nenhum jogo encontrado" filters={filters} onFilters={onFilters}>
                {search ? <OtherKinds search={search} onKind={onKind} /> : null}
              </NothingFound>
            )
      }
      ListFooterComponent={<>{items.length ? <PageEnd query={query} label="Carregando mais jogos…" /> : null}<KeyboardSpace /></>}
    />
  );
}

function RowsPanel<T extends { id: string }>({ search, query, renderItem, header, empty, loading }: {
  search: string;
  query: UseInfiniteQueryResult<T[], Error>;
  renderItem: ListRenderItem<T>;
  header?: ComponentProps<typeof FlatList>['ListHeaderComponent'];
  empty: ReactNode;
  loading: string;
}) {
  const styles = useStyles();
  const paddingBottom = useScrollBottomSpace();
  const listRef = useResultsList<T>(search);
  return (
    <FlatList
      {...scrolling}
      ref={listRef}
      style={styles.panel}
      contentContainerStyle={[styles.content, { paddingBottom }]}
      data={query.data ?? []}
      keyExtractor={item => item.id}
      renderItem={renderItem}
      onEndReached={() => loadMore(query)}
      onEndReachedThreshold={0.4}
      refreshing={false}
      onRefresh={() => void query.refetch()}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <>
          {query.isLoading ? <LoadingState label={loading} />
            : query.isError ? <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
              : empty}
        </>
      }
      ListFooterComponent={<>{query.data?.length ? <PageEnd query={query} label={loading} /> : null}<KeyboardSpace /></>}
    />
  );
}

const renderList: ListRenderItem<CommunityList> = ({ item }) => <CommunityListRow item={item} />;
const renderPerson: ListRenderItem<CommunityPerson> = ({ item }) => <PersonRow person={item} />;

export function ListsPanel({ search, order, onOrder, filters, onFilters }: FilterProps & {
  search: string;
  order: ListSort;
  onOrder: (order: ListSort) => void;
}) {
  const query = useListSearch({
    search: search || undefined,
    genre: filters.genre ?? undefined,
    yearFrom: filters.year ?? undefined,
    yearTo: filters.year ?? undefined,
    sort: order,
  });
  return (
    <RowsPanel
      search={search}
      query={query}
      renderItem={renderList}
      loading="Carregando listas…"
      empty={<NothingFound title="Nenhuma lista encontrada" filters={{ ...filters, platform: null }} onFilters={onFilters} />}
      header={
        <FilterRow>
          <GenreAndYear filters={filters} onFilters={onFilters} />
          <FilterMenu title="Ordem" options={LIST_ORDERS} value={order} onChange={onOrder} />
        </FilterRow>
      }
    />
  );
}

function SuggestedPeoplePanel() {
  const styles = useStyles();
  const query = useSuggestedPeople();
  return (
    <RowsPanel
      search=""
      query={query}
      renderItem={renderPerson}
      loading="Carregando sugestões…"
      empty={<EmptyState icon="people-outline" title="Nenhuma sugestão agora" description="Busque pelo nome para encontrar alguém." />}
      header={query.data?.length ? <Text style={styles.sectionTitle} accessibilityRole="header">{PEOPLE_SUGGESTIONS.title}</Text> : undefined}
    />
  );
}

export function PeoplePanel({ search }: { search: string }) {
  return search ? <PeopleFound search={search} /> : <SuggestedPeoplePanel />;
}

function PeopleFound({ search }: { search: string }) {
  const query = usePeopleSearch({ search });
  return <RowsPanel search={search} query={query} renderItem={renderPerson} loading="Carregando pessoas…" empty={<NothingFound title="Ninguém encontrado" />} />;
}

function OverviewSection({ title, kind, onKind, children }: { title: string; kind: SearchKind; onKind: OpenKind; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
        <Pressable onPress={() => onKind(kind)} accessibilityRole="button" accessibilityLabel={`Ver todos: ${title}`} style={pressedStyle(styles.seeAll)}>
          <Text style={styles.seeAllLabel}>Ver todos</Text>
        </Pressable>
      </View>
      {children}
    </View>
  );
}

const NO_GAMES: Game[] = [];

export function OverviewPanel({ search, onKind }: { search: string; onKind: OpenKind }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const paddingBottom = useScrollBottomSpace();
  const scrollRef = useTabScrollToTop<ScrollViewInstance>();
  const handlers = useGameHandlers();
  const query = useSearchOverview(search);
  const games = useGameItems(query.data?.games.items ?? NO_GAMES);
  const { lists, people } = query.data ?? {};
  return (
    <ScrollView
      {...scrolling}
      ref={scrollRef}
      style={styles.panel}
      contentContainerStyle={[styles.content, { paddingBottom }]}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => void query.refetch()} tintColor={colors.violet400} />}
    >
      {query.isPending ? <LoadingState label="Carregando…" /> : null}
      {query.isError && !query.data ? <ErrorState message={query.error.message} onRetry={() => void query.refetch()} /> : null}
      {games.length ? <OverviewSection title="Jogos" kind="jogos" onKind={onKind}><GamePreview {...handlers} items={games.slice(0, 4)} /></OverviewSection> : null}
      {lists?.items.length ? (
        <OverviewSection title="Listas" kind="listas" onKind={onKind}>
          <View>{lists.items.map(item => <CommunityListRow key={item.id} item={item} />)}</View>
        </OverviewSection>
      ) : null}
      {people?.items.length ? (
        <OverviewSection title="Pessoas" kind="pessoas" onKind={onKind}>
          <View>{people.items.map(person => <PersonRow key={person.id} person={person} />)}</View>
        </OverviewSection>
      ) : null}
      {query.data && !games.length && !lists?.items.length && !people?.items.length ? <NothingFound title="Nada encontrado" /> : null}
      <KeyboardSpace />
    </ScrollView>
  );
}

const useStyles = themedStyles(colors => ({
  panel: { flex: 1 },
  content: { paddingHorizontal: spacing.lg },
  filterRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginBottom: spacing.md },
  filterScroll: { flex: 1 },
  filters: { alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingRight: spacing.sm },
  others: { gap: spacing.sm, marginTop: spacing.lg },
  section: { marginBottom: spacing.xl },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginBottom: spacing.xs },
  sectionTitle: { ...typography.h3, color: colors.foreground },
  seeAll: { minHeight: 44, justifyContent: 'center', paddingLeft: spacing.lg },
  seeAllLabel: { ...typography.small, fontWeight: '700', color: colors.violet300 },
}));
