import { memo, startTransition, useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { View } from 'react-native';
import type PagerView from 'react-native-pager-view';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { SEARCH_ALL_GAMES, useAnnouncedGames, useCatalogGames, useDebouncedValue, useCommunityLists, useHasRatedGames, usePeopleSearch, useSearchAll, useSuggestedPeople, type CatalogFilters } from '@clube-do-jogo/client';
import { announcedEntry, exploreOrder, searchKindLabels, userErrorMessage, type AnnouncedGame, type CommunityList, type CommunityPerson, type ExploreSearch, type Game } from '@clube-do-jogo/domain';
import { platformCatalog, SEARCH_GAME_ORDERS, SEARCH_GENRES, SEARCH_KINDS, SEARCH_LIST_ORDERS, SEARCH_YEARS, searchLink, type SearchKind, type SearchLink } from '@clube-do-jogo/domain/catalog-taxonomy';
import { useApp } from '@/boot/app-provider';
import { usePref } from '@/lib/prefs';
import { useRatingScale } from '@/lib/rating-scale';
import { useBottomRoom } from '@/shell/insets';
import { useTabRetap } from '@/shell/tab-retap';
import { Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { ChipRow, Segmented } from '@/ui/controls';
import { EmptyState } from '@/ui/feedback';
import { SearchField } from '@/ui/fields';
import { SectionHeader } from '@/ui/list';
import { AnimatedPagerView, usePagerPosition } from '@/ui/pager';
import { PullMark, useRefresh, useRestingOffset } from '@/ui/pull-mark';
import { TopBar } from '@/ui/screen';
import { CatalogPending } from './CatalogPending';
import { CommunityLists, CommunityPeople, FilterChip, GameCell, GameGridSkeleton, RowsSkeleton, SearchSection } from './SearchParts';
import { bounded } from '@/ui/bounded';

const CONSOLES = platformCatalog.map(({ id, name }) => ({ value: String(id), label: name }));
const KIND_OPTIONS = SEARCH_KINDS.map((value) => ({ value, label: searchKindLabels[value].label }));
const NO_FILTERS = { console: '', genero: '', ano: '', ordem: '' };
type Filters = typeof NO_FILTERS;
type View_ = 'grid' | 'list';

const SEARCH_SETTLE_MS = 350;

const SearchBox = memo(function SearchBox({ initial, placeholder, label, onSearch }: { initial: string; placeholder: string; label: string; onSearch: (search: string) => void }) {
  const [text, setText] = useState(initial);
  const settled = useDebouncedValue(text.trim(), SEARCH_SETTLE_MS);
  const latest = useRef(onSearch);
  useEffect(() => {
    latest.current = onSearch;
  });
  useEffect(() => {
    latest.current(settled);
  }, [settled]);
  return <SearchField value={text} onChangeText={setText} placeholder={placeholder} accessibilityLabel={label} className="flex-1" returnKeyType="search" />;
});

function LoadFailure({ title, error, retry, busy }: { title: string; error: Error | null; retry: () => unknown; busy: boolean }) {
  return <EmptyState icon="cloud-off" title={title} message={userErrorMessage(error, 'Confira sua conexão e tente de novo.')} action={<Button variant="tinted" title="Tentar novamente" loading={busy} onPress={() => void retry()} />} />;
}

function Footer({ loading, error }: { loading: boolean; error: Error | null }) {
  if (error) return <Text className="mt-6 text-center text-subhead text-sys-red">{userErrorMessage(error, 'Não foi possível carregar mais.')}</Text>;
  return loading ? <View className="mt-6 items-center"><GameGridSkeleton count={2} /></View> : null;
}

const idOf = (item: { id: string }) => item.id;

function useRetapToTop<T>() {
  const list = useRef<FlashListRef<T>>(null);
  useTabRetap(() => list.current?.scrollToOffset({ offset: 0, animated: true }));
  return list;
}

interface Paged<T> {
  items: T[] | undefined;
  error: Error | null;
  isError: boolean;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  isPlaceholderData: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => unknown;
  refetch: () => Promise<unknown>;
}

function PagedList<T extends { id: string }>({ query, header, footer, skeleton, empty, errorTitle, columns = 1, renderItem }: { query: Paged<T>; header: ReactElement; footer?: ReactNode; skeleton: ReactNode; empty: ReactNode; errorTitle: string; columns?: number; renderItem: (item: T) => ReactElement }) {
  const room = useBottomRoom();
  const refresh = useRefresh(query.refetch);
  const resting = useRestingOffset();
  const { items } = query;
  const list = useRetapToTop<T>();
  const renderCell = useCallback(
    ({ item, index }: { item: T; index: number }) => (
      <View style={columns > 1 ? { flex: 1, paddingLeft: index % columns ? 6 : 0, paddingRight: index % columns ? 0 : 6, paddingBottom: 16 } : undefined}>{renderItem(item)}</View>
    ),
    [columns, renderItem],
  );
  const body = query.isError && !items?.length ? (
    <LoadFailure title={errorTitle} error={query.error} retry={query.refetch} busy={query.isFetching} />
  ) : !items || (query.isPlaceholderData && !items.length) ? (
    skeleton
  ) : (
    empty
  );
  const scroller = (
    <FlashList
      ref={list}
      key={columns}
      data={items ?? []}
      numColumns={columns}
      keyExtractor={idOf}
      renderItem={renderCell}
      ListHeaderComponent={header}
      ListEmptyComponent={<View style={{ minHeight: 320 }}>{body}</View>}
      ListFooterComponent={
        <>
          <Footer loading={query.isFetchingNextPage} error={query.isFetchNextPageError ? query.error : null} />
          {footer}
        </>
      }
      onEndReachedThreshold={0.6}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage && !query.isFetchNextPageError) void query.fetchNextPage();
      }}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room, opacity: query.isPlaceholderData && items?.length ? 0.5 : 1 }}
      refreshControl={refresh?.control}
      onScrollEndDrag={resting.onScrollEndDrag}
      onMomentumScrollEnd={resting.onMomentumScrollEnd}
    />
  );
  return refresh ? (
    <PullMark key={columns} refresh={refresh} offset={resting.offset}>
      {scroller}
    </PullMark>
  ) : (
    scroller
  );
}

function OrderChips({ catalog, hasRated, search, announced, setFilters }: { catalog: CatalogFilters; hasRated: boolean | undefined; search: string; announced: boolean; setFilters: (next: Partial<Filters>) => void }) {
  return (
    <View className="mb-4">
      <ChipRow label="Filtros de jogos">
        {announced ? null : (
          <>
            <FilterChip label="Console" anyLabel="Todos os consoles" value={catalog.platform} options={CONSOLES} onChange={(console) => setFilters({ console })} />
            <FilterChip label="Gênero" anyLabel="Todos os gêneros" value={catalog.genre} options={SEARCH_GENRES} onChange={(genero) => setFilters({ genero })} />
            <FilterChip label="Ano" anyLabel="Todos os anos" value={catalog.year} options={SEARCH_YEARS} onChange={(ano) => setFilters({ ano })} />
          </>
        )}
        <FilterChip
          label="Ordem"
          value={announced ? 'announced' : catalog.source}
          options={SEARCH_GAME_ORDERS.filter(({ value }) => (hasRated || value !== 'rated') && (!search || value !== 'announced'))}
          onChange={(ordem) => setFilters({ ordem: ordem === 'recent' ? '' : ordem })}
        />
      </ChipRow>
    </View>
  );
}

function GamesPanel({ search, filters, setFilters, view, onKind }: { search: string; filters: Filters; setFilters: (next: Partial<Filters>) => void; view: View_; onKind: (kind: SearchKind) => void }) {
  const hasRated = useHasRatedGames();
  const chosen = exploreOrder(filters.ordem);
  const announced = chosen === 'announced' && !search;
  const source = chosen === 'announced' ? 'recent' : chosen;
  const catalog: CatalogFilters = { search, source: hasRated === false && source === 'rated' ? 'recent' : source, platform: filters.console, genre: filters.genero, year: filters.ano };
  const header = <OrderChips catalog={catalog} hasRated={hasRated} search={search} announced={announced} setFilters={setFilters} />;
  return announced ? <AnnouncedPanel header={header} view={view} /> : <CatalogPanel search={search} catalog={catalog} header={header} setFilters={setFilters} view={view} onKind={onKind} />;
}

function AnnouncedPanel({ header, view }: { header: ReactElement; view: View_ }) {
  const { userId, isDemo } = useApp();
  const [scale] = useRatingScale();
  const query = useAnnouncedGames();
  const signedIn = !!userId || isDemo;
  const renderGame = useCallback((item: AnnouncedGame) => <GameCell game={item.game} scale={scale} signedIn={signedIn} view={view} meta={announcedEntry(item).meta} />, [scale, signedIn, view]);
  return (
    <PagedList<AnnouncedGame & { id: string }>
      query={query}
      header={header}
      columns={view === 'grid' ? 2 : 1}
      errorTitle="Não foi possível carregar os anúncios"
      skeleton={<GameGridSkeleton count={8} view={view} />}
      empty={<EmptyState icon="megaphone" title="Nenhum anúncio recente" message="Os jogos anunciados nos últimos meses aparecem aqui." />}
      renderItem={renderGame}
    />
  );
}

function CatalogPanel({ search, catalog, header, setFilters, view, onKind }: { search: string; catalog: CatalogFilters; header: ReactElement; setFilters: (next: Partial<Filters>) => void; view: View_; onKind: (kind: SearchKind) => void }) {
  const { userId, isDemo } = useApp();
  const [scale] = useRatingScale();
  const query = useCatalogGames(catalog);
  const filtered = Boolean(catalog.platform || catalog.genre || catalog.year);
  const signedIn = !!userId || isDemo;
  const renderGame = useCallback((game: Game) => <GameCell game={game} scale={scale} signedIn={signedIn} view={view} />, [scale, signedIn, view]);
  return (
    <PagedList<Game>
      query={query}
      header={header}
      columns={view === 'grid' ? 2 : 1}
      errorTitle="Não foi possível carregar os jogos"
      skeleton={<GameGridSkeleton count={8} view={view} />}
      empty={<NoGames search={search} filtered={filtered} onClear={() => setFilters({ console: '', genero: '', ano: '' })} onKind={onKind} />}
      renderItem={renderGame}
      footer={<CatalogPending search={search} enabled={!!userId && !isDemo} onPublished={query.refetch} />}
    />
  );
}

function CommunityMatches({ found, onKind }: { found: Pick<ExploreSearch, 'lists' | 'people'>; onKind: (kind: SearchKind) => void }) {
  return (
    <>
      {found.lists.items.length ? (
        <SearchSection title="Listas" all="Ver todas" onAll={() => onKind('listas')}>
          <CommunityLists lists={found.lists.items} />
        </SearchSection>
      ) : null}
      {found.people.items.length ? (
        <SearchSection title="Pessoas" all="Ver todas" onAll={() => onKind('pessoas')}>
          <CommunityPeople people={found.people.items} />
        </SearchSection>
      ) : null}
    </>
  );
}

function NoGames({ search, filtered, onClear, onKind }: { search: string; filtered: boolean; onClear: () => void; onKind: (kind: SearchKind) => void }) {
  const all = useSearchAll(search, search.trim().length > 1);
  return (
    <View className="gap-8">
      <EmptyState
        icon="search"
        title="Nenhum jogo encontrado"
        message={filtered ? 'Tente remover um filtro ou buscar por outro nome.' : 'Confira o nome ou busque por gênero ou console.'}
        action={filtered ? <Button variant="tinted" title="Limpar filtros" onPress={onClear} /> : undefined}
      />
      {all.data && !all.isPlaceholderData ? <CommunityMatches found={all.data} onKind={onKind} /> : null}
    </View>
  );
}

function AllPanel({ search, view, onKind }: { search: string; view: View_; onKind: (kind: SearchKind) => void }) {
  const room = useBottomRoom();
  const list = useRetapToTop<number>();
  const { userId, isDemo } = useApp();
  const [scale] = useRatingScale();
  const query = useSearchAll(search);
  const found = query.data;
  const games = found?.games.items.slice(0, SEARCH_ALL_GAMES) ?? [];
  let body: ReactNode;
  if (query.isError && !found) body = <LoadFailure title="Não foi possível buscar" error={query.error} retry={query.refetch} busy={query.isFetching} />;
  else if (!found) body = <GameGridSkeleton count={SEARCH_ALL_GAMES} view={view} />;
  else if (!found.games.items.length && !found.lists.items.length && !found.people.items.length) body = <EmptyState icon="search" title="Nada encontrado" message="Confira o nome ou busque por outra palavra." />;
  else
    body = (
      <View className="gap-8" style={{ opacity: query.isPlaceholderData ? 0.5 : 1 }}>
        {games.length ? (
          <SearchSection title="Jogos" all="Ver todos" onAll={() => onKind('jogos')}>
            {view === 'grid' ? (
              <View className="flex-row flex-wrap" style={{ rowGap: 16 }}>
                {bounded(games, SEARCH_ALL_GAMES).map((game, i) => (
                  <View key={game.id} style={{ width: '50%', paddingLeft: i % 2 ? 6 : 0, paddingRight: i % 2 ? 0 : 6 }}>
                    <GameCell game={game} scale={scale} signedIn={!!userId || isDemo} view="grid" />
                  </View>
                ))}
              </View>
            ) : (
              bounded(games, SEARCH_ALL_GAMES).map((game) => <GameCell key={game.id} game={game} scale={scale} signedIn={!!userId || isDemo} view="list" />)
            )}
          </SearchSection>
        ) : null}
        <CommunityMatches found={found} onKind={onKind} />
      </View>
    );
  return (
    <FlashList
      ref={list}
      data={[0]}
      renderItem={() => <>{body}</>}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room }}
    />
  );
}

const renderListCell = (item: CommunityList) => (
  <View className="mb-3">
    <CommunityLists lists={[item]} />
  </View>
);

const renderPersonCell = (person: CommunityPerson) => (
  <View className="mb-2">
    <CommunityPeople people={[person]} />
  </View>
);

function ListsPanel({ search, filters, setFilters }: { search: string; filters: Filters; setFilters: (next: Partial<Filters>) => void }) {
  const sort = filters.ordem === 'size' ? 'size' : 'recent';
  const query = useCommunityLists({ search, genre: filters.genero, year: filters.ano, sort });
  const header = (
    <View className="mb-4">
      <ChipRow label="Filtros de listas">
        <FilterChip label="Gênero" anyLabel="Todos os gêneros" value={filters.genero} options={SEARCH_GENRES} onChange={(genero) => setFilters({ genero })} />
        <FilterChip label="Ano" anyLabel="Todos os anos" value={filters.ano} options={SEARCH_YEARS} onChange={(ano) => setFilters({ ano })} />
        <FilterChip label="Ordem" value={sort} options={SEARCH_LIST_ORDERS} onChange={(ordem) => setFilters({ ordem: ordem === 'recent' ? '' : ordem })} />
      </ChipRow>
    </View>
  );
  return (
    <PagedList<CommunityList>
      query={query}
      header={header}
      errorTitle="Não foi possível carregar as listas"
      skeleton={<RowsSkeleton count={6} kind="lists" />}
      empty={<EmptyState icon="list-ordered" title="Nenhuma lista encontrada" message={search || filters.genero || filters.ano ? 'Tente outra palavra ou remova um filtro.' : 'As listas públicas aparecem aqui.'} />}
      renderItem={renderListCell}
    />
  );
}

function PeoplePanel({ search }: { search: string }) {
  const room = useBottomRoom();
  const list = useRetapToTop<number>();
  const found = usePeopleSearch(search);
  const suggested = useSuggestedPeople();
  if (search)
    return (
      <PagedList<CommunityPerson>
        query={found}
        header={<View />}
        errorTitle="Não foi possível carregar as pessoas"
        skeleton={<RowsSkeleton count={8} kind="people" />}
        empty={<EmptyState icon="users-round" title="Ninguém encontrado" message="Confira o nome e tente de novo." />}
        renderItem={renderPersonCell}
      />
    );
  const people = suggested.data?.filter((person) => !person.i_follow && !person.follow_requested);
  let body: ReactNode;
  if (suggested.isError && !people) body = <LoadFailure title="Não foi possível carregar as pessoas" error={suggested.error} retry={suggested.refetch} busy={suggested.isFetching} />;
  else if (!people) body = <RowsSkeleton count={8} kind="people" joined />;
  else if (!people.length) body = <EmptyState icon="users-round" title="Nenhuma sugestão agora" message="Busque pelo nome para encontrar alguém." />;
  else
    body = (
      <View className="gap-3">
        <SectionHeader title={suggested.title} />
        <CommunityPeople people={people} />
      </View>
    );
  return <FlashList ref={list} data={[0]} renderItem={() => <>{body}</>} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room }} />;
}

export function JogosPage() {
  const params = useLocalSearchParams<{ em?: string; ordem?: string; q?: string }>();
  const [initialLink] = useState(() => searchLink(params));
  const [kind, setKind] = useState<SearchKind>(initialLink.kind);
  const [initialText] = useState(params.q ?? '');
  const [search, setSearch] = useState(initialText.trim());
  const [filters, setAllFilters] = useState<Filters>({ ...NO_FILTERS, ordem: initialLink.ordem });
  const [view, setView] = usePref<View_>('explorar-view', 'grid');
  const pager = useRef<PagerView>(null);
  const index = SEARCH_KINDS.indexOf(kind);
  const { position, onPageScroll } = usePagerPosition(index);
  const target = useRef(index);
  const wanted = useRef(kind);

  const showKind = (next: SearchKind) => {
    if (wanted.current === next) return;
    wanted.current = next;
    startTransition(() => {
      setKind(next);
      setAllFilters(NO_FILTERS);
    });
  };
  const changeKind = (next: SearchKind) => {
    const at = SEARCH_KINDS.indexOf(next);
    if (at === target.current) return;
    target.current = at;
    pager.current?.setPage(at);
    showKind(next);
  };
  const openLink = useCallback(({ kind: next, ordem }: SearchLink) => {
    const at = SEARCH_KINDS.indexOf(next);
    if (at !== target.current) {
      target.current = at;
      pager.current?.setPage(at);
    }
    wanted.current = next;
    startTransition(() => {
      setKind(next);
      setAllFilters({ ...NO_FILTERS, ordem });
    });
  }, [target, wanted]);
  const { em: linkedKind, ordem: linkedOrder } = params;
  useEffect(() => {
    if (!linkedKind && !linkedOrder) return;
    openLink(searchLink({ em: linkedKind, ordem: linkedOrder }));
    router.setParams({ em: undefined, ordem: undefined });
  }, [linkedKind, linkedOrder, openLink]);
  const setFilters = (next: Partial<Filters>) => setAllFilters((current) => ({ ...current, ...next }));
  const grid = view === 'grid';
  const { field, placeholder } = searchKindLabels[kind];

  return (
    <View className="flex-1">
      <TopBar title="Buscar" />
      <View className="gap-3 px-4 pb-1 pt-2">
        <View className="flex-row items-center gap-2">
          <SearchBox initial={initialText} placeholder={placeholder} label={field} onSearch={setSearch} />
          {kind === 'jogos' || kind === 'tudo' ? <IconButton icon={grid ? 'list' : 'layout-grid'} label={grid ? 'Ver em lista' : 'Ver em grade'} onPress={() => setView(grid ? 'list' : 'grid')} /> : null}
        </View>
        <Segmented block label="Buscar em" value={kind} position={position} options={KIND_OPTIONS} onChange={changeKind} />
      </View>
      <AnimatedPagerView
        ref={pager}
        style={{ flex: 1 }}
        initialPage={index}
        onPageScroll={onPageScroll}
        onPageSelected={(e) => {
          const at = e.nativeEvent.position;
          target.current = at;
          showKind(SEARCH_KINDS[at] ?? 'jogos');
        }}
      >
        <View key="jogos" collapsable={false} style={{ flex: 1 }}>
          {kind === 'jogos' ? <GamesPanel search={search} filters={filters} setFilters={setFilters} view={view} onKind={changeKind} /> : null}
        </View>
        <View key="tudo" collapsable={false} style={{ flex: 1 }}>
          {kind === 'tudo' ? <AllPanel search={search} view={view} onKind={changeKind} /> : null}
        </View>
        <View key="listas" collapsable={false} style={{ flex: 1 }}>
          {kind === 'listas' ? <ListsPanel search={search} filters={filters} setFilters={setFilters} /> : null}
        </View>
        <View key="pessoas" collapsable={false} style={{ flex: 1 }}>
          {kind === 'pessoas' ? <PeoplePanel search={search} /> : null}
        </View>
      </AnimatedPagerView>
    </View>
  );
}
