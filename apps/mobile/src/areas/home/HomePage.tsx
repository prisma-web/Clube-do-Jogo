import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { keys, scopeOf, useClientSession, useExploreFriends, useExploreHome, usePendingVotes } from '@clube-do-jogo/client';
import { everyoneSections, friendSections, friendsEmptyState } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Button } from '@/ui/button';
import { EmptyState, QueryState, SkeletonHold, useDelayedFlag } from '@/ui/feedback';
import { Screen, TabScreen } from '@/ui/screen';
import { ClubStrip, GotyAnonCard, GotyCard, PendingVotesCard, useGotyLast } from './cards';
import { FeedSections } from './feed';
import { SectionsSkeleton } from './parts';

const TABS = [
  { value: 'todos', label: 'Todos' },
  { value: 'amigos', label: 'Amigos' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function EveryoneFeed({ waiting = false }: { waiting?: boolean }) {
  const { userId } = useApp();
  const home = useExploreHome();
  const gotyLast = useGotyLast();
  const holding = useDelayedFlag(waiting);
  const goty = userId ? <GotyCard /> : <GotyAnonCard />;
  if (waiting || holding)
    return (
      <SkeletonHold shown={holding}>
        <SectionsSkeleton />
      </SkeletonHold>
    );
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

function useHomeRefresh() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return async (tab: Tab | null) => {
    const scope = scopeOf(session);
    const targets = tab === 'amigos' ? [keys.exploreFriends(session)] : [keys.exploreHome(session), ...['pending-votes', 'goty', 'clubs', 'meetings', 'notifications'].map((root) => [root, ...scope])];
    await Promise.all(targets.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  };
}

export function HomePage() {
  const { userId, ready } = useApp();
  const params = useLocalSearchParams<{ ver?: string }>();
  const refresh = useHomeRefresh();
  const pendingVotes = usePendingVotes();
  const waitingPending = pendingVotes.isLoading;
  const tab: Tab = params.ver === 'amigos' ? 'amigos' : 'todos';
  if (!ready)
    return (
      <Screen title="Início">
        <SectionsSkeleton />
      </Screen>
    );
  if (!userId)
    return (
      <Screen title="Início" onRefresh={() => refresh(null)}>
        <EveryoneFeed />
      </Screen>
    );
  return (
    <TabScreen
      title="Início"
      switcher="segmented"
      label="De quem"
      gap={16}
      value={tab}
      onChange={(next) => router.setParams({ ver: next === 'todos' ? undefined : next })}
      tabs={[
        {
          ...TABS[0],
          onRefresh: () => refresh('todos'),
          content: (
            <>
              <ClubStrip />
              <PendingVotesCard />
              <EveryoneFeed waiting={waitingPending} />
            </>
          ),
        },
        { ...TABS[1], onRefresh: () => refresh('amigos'), content: <FriendsFeed /> },
      ]}
    />
  );
}
