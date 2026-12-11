import { useMemo, type ReactElement, type ReactNode } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { keys, scopeOf, useClientSession, useExploreFriends, useExploreHome, usePendingVotes } from '@clube-do-jogo/client';
import { everyoneSections, friendSections, friendsEmptyState } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Button } from '@/ui/button';
import { EmptyState, SkeletonHold, useDelayedFlag } from '@/ui/feedback';
import { ListScreen, Screen, TabScreen } from '@/ui/screen';
import { ClubStrip, GotyAnonCard, GotyCard, PendingVotesCard, useGotyLast } from './cards';
import { FeedList } from './feed';
import { SectionsSkeleton } from './parts';

const TABS = [
  { value: 'todos', label: 'Todos' },
  { value: 'amigos', label: 'Amigos' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function FeedError({ error, retry }: { error: Error | null; retry: () => unknown }) {
  return <EmptyState icon="alert-circle" title="Não foi possível carregar" message={error?.message} action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void retry()} />} />;
}

function Loading({ shown }: { shown: boolean }) {
  return (
    <SkeletonHold shown={shown}>
      <SectionsSkeleton />
    </SkeletonHold>
  );
}

function EveryoneFeed({ top, waiting = false }: { top?: ReactNode; waiting?: boolean }) {
  const { userId } = useApp();
  const home = useExploreHome();
  const gotyLast = useGotyLast();
  const held = useDelayedFlag(waiting);
  const loading = home.data === undefined && !home.error;
  const holding = useDelayedFlag(loading || waiting);
  const blocked = waiting || held;
  const sections = useMemo(() => (home.data && !blocked ? everyoneSections(home.data, Boolean(userId)) : []), [home.data, blocked, userId]);
  const goty = blocked ? null : userId ? <GotyCard /> : <GotyAnonCard />;
  const lead = gotyLast ? null : goty;
  const empty = blocked || loading ? <Loading shown={holding} /> : home.data ? undefined : <FeedError error={home.error} retry={home.refetch} />;
  return (
    <FeedList
      sections={sections}
      viewerId={userId}
      header={
        top || lead ? (
          <>
            {top}
            {lead}
          </>
        ) : undefined
      }
      footer={gotyLast ? goty : undefined}
      empty={empty}
    />
  );
}

function FriendsFeed() {
  const { userId } = useApp();
  const query = useExploreFriends();
  const loading = query.data === undefined && !query.error;
  const holding = useDelayedFlag(loading);
  const sections = useMemo(() => (query.data ? friendSections(query.data) : []), [query.data]);
  let empty: ReactElement | undefined;
  if (loading) empty = <Loading shown={holding} />;
  else if (!query.data) empty = <FeedError error={query.error} retry={query.refetch} />;
  else if (!sections.length) {
    const copy = friendsEmptyState(Boolean(query.data.friends));
    empty = <EmptyState icon={query.data.friends ? 'users-round' : 'user-round-plus'} title={copy.title} message={copy.message} action={<Button title={copy.action} onPress={() => go(copy.href)} />} />;
  }
  return <FeedList sections={sections} viewerId={userId} empty={empty} />;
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
      <ListScreen title="Início" onRefresh={() => refresh(null)}>
        <EveryoneFeed />
      </ListScreen>
    );
  return (
    <TabScreen
      title="Início"
      label="De quem"
      gap={16}
      value={tab}
      onChange={(next) => router.setParams({ ver: next === 'todos' ? undefined : next })}
      tabs={[
        {
          ...TABS[0],
          list: true,
          onRefresh: () => refresh('todos'),
          content: (
            <EveryoneFeed
              waiting={waitingPending}
              top={
                <>
                  <ClubStrip />
                  <PendingVotesCard />
                </>
              }
            />
          ),
        },
        { ...TABS[1], list: true, onRefresh: () => refresh('amigos'), content: <FriendsFeed /> },
      ]}
    />
  );
}
