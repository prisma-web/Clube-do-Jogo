import { useCallback, useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState } from '@/components/StateViews';
import { SwipeTabs, type SwipeTabOption } from '@/components/SwipeTabs';
import { ClubStrip, GotyCard, LogCard, PostCard } from '@/features/home/HomeCards';
import { PendingVotesCard } from '@/features/home/PendingVotesCard';
import { SectionSkeleton, SectionTitle } from '@/features/home/HomeSection';
import { GamesShelf, ListsShelf, PeopleShelf } from '@/features/home/HomeShelves';
import { friendRows, homeRows, type HomeFilter, type HomeRow } from '@/features/home/home-rows';
import { useScrollBottomSpace } from '@/hooks/use-scroll-bottom-space';
import { useSectionTab } from '@/hooks/use-section-tab';
import { useTabScrollToTop } from '@/hooks/use-tab-scroll-to-top';
import { useApp } from '@/state/app-provider';
import { useFollowSuggestion, useFriends, useHome } from '@/state/explore-queries';
import { spacing, themedStyles } from '@/theme';

const FILTERS: ReadonlyArray<SwipeTabOption<HomeFilter>> = [
  { value: 'todos', label: 'Todos' },
  { value: 'amigos', label: 'Amigos' },
];

export default function HomeScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { ver } = useLocalSearchParams<{ ver?: string }>();
  const [filter, setFilter] = useSectionTab<HomeFilter>('todos');

  useFocusEffect(useCallback(() => {
    if (ver !== 'amigos') return;
    setFilter('amigos');
    router.setParams({ ver: undefined });
  }, [router, setFilter, ver]));

  return (
    <Screen scroll={false} contentContainerStyle={styles.noPad}>
      <SwipeTabs fill options={FILTERS} value={filter} onChange={setFilter} accessibilityLabel="De quem" barStyle={styles.filter}>
        {tab => <HomeFeed filter={tab} />}
      </SwipeTabs>
    </Screen>
  );
}

function HomeFeed({ filter }: { filter: HomeFilter }) {
  const styles = useStyles();
  const router = useRouter();
  const paddingBottom = useScrollBottomSpace();
  const { isDemo } = useApp();
  const [pulling, setPulling] = useState(false);
  const follow = useFollowSuggestion();
  const listRef = useTabScrollToTop<FlatList<HomeRow>>();
  const showingFriends = filter === 'amigos';
  const home = useHome({ enabled: !showingFriends });
  const friends = useFriends({ enabled: showingFriends });
  const query = showingFriends ? friends : home;

  const rows = useMemo(
    () => (showingFriends
      ? friendRows(friends.data, friends.isPending && !isDemo)
      : homeRows(home.data, home.isPending && !isDemo)),
    [friends.data, friends.isPending, home.data, home.isPending, isDemo, showingFriends],
  );

  async function refresh() {
    setPulling(true);
    await query.refetch();
    setPulling(false);
  }

  const renderRow = useCallback(({ item }: { item: HomeRow }) => {
    switch (item.kind) {
      case 'club': return <ClubStrip />;
      case 'votes': return <PendingVotesCard />;
      case 'goty': return <GotyCard />;
      case 'post': return <PostCard post={item.post} />;
      case 'title': return <SectionTitle title={item.title} />;
      case 'games': return <GamesShelf title={item.title} items={item.items} target={item.target} />;
      case 'log': return <LogCard item={item.item} />;
      case 'lists': return <ListsShelf title={item.title} lists={item.lists} />;
      case 'people': return <PeopleShelf people={item.people} onFollow={follow} />;
      case 'skeleton': return <SectionSkeleton />;
    }
  }, [follow]);

  const failed = query.isError && !query.data;
  const followsNobody = friends.data?.friends === 0;

  return (
    <FlatList
      ref={listRef}
      data={rows}
      keyExtractor={item => item.key}
      renderItem={renderRow}
      initialNumToRender={5}
      windowSize={7}
      refreshing={pulling}
      onRefresh={isDemo ? undefined : () => void refresh()}
      contentContainerStyle={[styles.list, { paddingBottom }]}
      ListEmptyComponent={failed ? undefined : (
        <View style={styles.empty}>
          <EmptyState
            icon="people-outline"
            title={followsNobody ? 'Você ainda não segue ninguém' : 'Nada novo dos seus amigos'}
            description="Siga pessoas para ver o que elas jogam, as notas e as listas."
          />
          <Button label="Encontrar pessoas" onPress={() => router.navigate({ pathname: '/(app)/(tabs)/jogos', params: { em: 'pessoas' } })} />
        </View>
      )}
      ListFooterComponent={failed ? <ErrorState message={query.error.message} onRetry={() => void query.refetch()} /> : undefined}
    />
  );
}

const useStyles = themedStyles(() => ({
  noPad: { paddingHorizontal: 0, paddingTop: 0 },
  list: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  filter: { marginHorizontal: spacing.lg, marginTop: spacing.lg, marginBottom: spacing.sm },
  empty: { gap: spacing.lg },
}));
