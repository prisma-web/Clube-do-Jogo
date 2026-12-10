import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import PagerView from 'react-native-pager-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { keys, scopeOf, useClientSession, useExploreFriends, useExploreHome } from '@clube-do-jogo/client';
import { everyoneSections, friendSections, friendsEmptyState } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { RetrospectiveBanner } from '@/areas/retrospective/banner';
import { useBottomRoom } from '@/shell/insets';
import { useColor } from '@/theme';
import { Button } from '@/ui/button';
import { Segmented } from '@/ui/controls';
import { EmptyState, QueryState } from '@/ui/feedback';
import { ClubStrip, GotyAnonCard, GotyCard, PendingVotesCard, useGotyLast } from './cards';
import { FeedSections } from './feed';
import { SectionsSkeleton } from './parts';

const TABS = [
  { value: 'todos', label: 'Todos' },
  { value: 'amigos', label: 'Amigos' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function EveryoneFeed() {
  const { userId } = useApp();
  const home = useExploreHome();
  const gotyLast = useGotyLast();
  const goty = userId ? <GotyCard /> : <GotyAnonCard />;
  return (
    <View className="gap-5">
      {gotyLast ? null : goty}
      <QueryState query={home} skeleton={<SectionsSkeleton />}>
        {(data) => <FeedSections sections={everyoneSections(data, Boolean(userId))} viewerId={userId} />}
      </QueryState>
      {gotyLast ? goty : null}
    </View>
  );
}

function FriendsFeed() {
  const { userId } = useApp();
  const query = useExploreFriends();
  return (
    <QueryState query={query} skeleton={<SectionsSkeleton />}>
      {(data) => {
        const sections = friendSections(data);
        if (sections.length) return <FeedSections sections={sections} viewerId={userId} />;
        const empty = friendsEmptyState(Boolean(data.friends));
        return <EmptyState icon={data.friends ? 'users-round' : 'user-round-plus'} title={empty.title} message={empty.message} action={<Button title={empty.action} onPress={() => go(empty.href)} />} />;
      }}
    </QueryState>
  );
}

function usePullRefresh(tab: Tab | null) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const tint = useColor('accent');
  const refresh = async () => {
    setRefreshing(true);
    const scope = scopeOf(session);
    const targets = tab === 'amigos' ? [keys.exploreFriends(session)] : [keys.exploreHome(session), ...['pending-votes', 'goty', 'clubs', 'meetings', 'notifications'].map((root) => [root, ...scope])];
    await Promise.all(targets.map((queryKey) => queryClient.invalidateQueries({ queryKey }))).finally(() => setRefreshing(false));
  };
  return <RefreshControl refreshing={refreshing} tintColor={tint} colors={[tint]} onRefresh={() => void refresh()} />;
}

function Page({ tab, children }: { tab: Tab | null; children: ReactNode }) {
  const room = useBottomRoom();
  const refresh = usePullRefresh(tab);
  return (
    <ScrollView refreshControl={refresh} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room, gap: 16 }}>
      {children}
    </ScrollView>
  );
}

export function HomePage() {
  const { userId, club } = useApp();
  const { top } = useSafeAreaInsets();
  const params = useLocalSearchParams<{ ver?: string }>();
  const pager = useRef<PagerView>(null);
  const tab: Tab = params.ver === 'amigos' ? 'amigos' : 'todos';
  const index = TABS.findIndex((t) => t.value === tab);
  useEffect(() => {
    pager.current?.setPage(index);
  }, [index]);
  const choose = (next: Tab) => {
    if (next === tab) return;
    router.setParams({ ver: next === 'todos' ? undefined : next });
  };
  if (!userId)
    return (
      <View className="flex-1 bg-bg" style={{ paddingTop: top }}>
        <Page tab={null}>
          <EveryoneFeed />
        </Page>
      </View>
    );
  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: top }}>
      <View className="px-4 pt-2">
        <Segmented
          block
          label="De quem"
          value={tab}
          options={TABS}
          onChange={(next) => {
            pager.current?.setPage(TABS.findIndex((t) => t.value === next));
            choose(next);
          }}
        />
      </View>
      <PagerView ref={pager} style={{ flex: 1 }} initialPage={index} onPageSelected={(e) => TABS[e.nativeEvent.position] && choose(TABS[e.nativeEvent.position].value)}>
        <View key="todos" collapsable={false}>
          <Page tab="todos">
            <ClubStrip />
            {club ? <RetrospectiveBanner /> : null}
            <PendingVotesCard />
            <EveryoneFeed />
          </Page>
        </View>
        <View key="amigos" collapsable={false}>
          <Page tab="amigos">
            <FriendsFeed />
          </Page>
        </View>
      </PagerView>
    </View>
  );
}
