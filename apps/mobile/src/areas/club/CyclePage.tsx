import { useCallback, useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { View } from 'react-native';
import { useClassProgress, useCycleArt, useThread } from '@clube-do-jogo/client';
import { spoilerVisibility, threadDayGroups, type ThreadMessage, linkPath } from '@clube-do-jogo/domain';
import { formatDayHeading } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton, useReveal } from '@/ui/feedback';
import { Card, ListRow } from '@/ui/list';
import { Avatar, usePosterRadius } from '@/ui/media';
import { Stars } from '@/ui/rating';
import { ListScreen, PageList, Screen } from '@/ui/screen';
import { bounded, CLUB_MEMBERS_MAX } from '@/ui/bounded';
import { MessageBubble, type BubbleActions } from './conversation/MessageBubble';
import { cycleThreadId } from './ConversationPage';
import { CyclesFailed } from './CyclesFailed';
import { CycleHero } from './CycleHero';
import { MonthClosingPost } from './MonthClosing';
import { ClubCard } from './ClubCard';
import { ProgressCounts, ProgressLabel, profileOf } from './ProgressBits';
import { useClubCycle } from './use-club-cycle';

type ThreadItem = { type: 'day'; key: string; at: string } | { type: 'message'; key: string; message: ThreadMessage; first: boolean };

function threadItems(messages: readonly ThreadMessage[]): ThreadItem[] {
  return threadDayGroups(messages).flatMap(({ items, newDay }): ThreadItem[] => [
    ...(newDay ? [{ type: 'day' as const, key: `day:${items[0].id}`, at: items[0].created_at }] : []),
    ...items.map((message, index): ThreadItem => ({ type: 'message', key: message.id, message, first: index === 0 })),
  ]);
}

const threadKey = (item: ThreadItem) => item.key;
const threadType = (item: ThreadItem) => item.type;
const NO_THREAD: ThreadItem[] = [];

function DayDivider({ at }: { at: string }) {
  return (
    <View className="my-3 items-center">
      <View className="rounded-button bg-fill-3 px-3 py-1">
        <Text className="text-caption font-medium text-label-2">{formatDayHeading(at)}</Text>
      </View>
    </View>
  );
}

function ReadOnlyThread({ threadId, finishedGameIds, header }: { threadId: string; finishedGameIds: readonly string[]; header: ReactNode }) {
  const { userId, profile } = useApp();
  const myId = userId ?? '';
  const thread = useThread('cycle', threadId, { id: myId, name: profile?.name || 'Você', avatar_url: profile?.avatar_url ?? null, avatar_crop: profile?.avatar_crop ?? null });
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());
  const finishedKey = finishedGameIds.join(' ');
  const viewer = useMemo(() => ({ userId: myId || null, finishedGameIds: new Set(finishedKey ? finishedKey.split(' ') : []) }), [myId, finishedKey]);
  const state = thread.state;
  const messages = state?.messages;
  const items = useMemo(() => threadItems(messages ?? []), [messages]);
  const actions = useMemo<BubbleActions>(
    () => ({
      onOpen: () => {},
      onReact: () => {},
      onJump: () => {},
      onReveal: (id) => setRevealed((current) => new Set(current).add(id)),
    }),
    [],
  );
  const render = useCallback(
    ({ item }: { item: ThreadItem }) => {
      if (item.type === 'day') return <DayDivider at={item.at} />;
      const { message } = item;
      const spoiler = revealed.has(message.id)
        ? message.spoiler
          ? 'revealed'
          : 'plain'
        : spoilerVisibility({ spoiler: message.spoiler ? { hint: message.spoiler_hint ?? null } : null, user_id: message.user_id, game_id: message.game_id ?? '' }, viewer);
      return <MessageBubble message={message} myId={myId} first={item.first} canWrite={false} highlighted={false} spoiler={spoiler} actions={actions} />;
    },
    [revealed, viewer, myId, actions],
  );
  let empty: ReactElement;
  if (state) empty = <EmptyState icon="message-circle" title="Nenhuma mensagem ainda" message="Ninguém escreveu na conversa deste ciclo." />;
  else if (thread.query.isError) empty = <EmptyState icon="cloud-off" title="Não foi possível carregar a conversa" action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void thread.query.refetch()} />} />;
  else
    empty = (
      <View className="gap-3">
        <Skeleton className="h-11 w-2/3 rounded-card" />
        <Skeleton className="h-11 w-1/2 rounded-card" />
      </View>
    );
  return (
    <PageList
      data={items}
      renderItem={render}
      keyExtractor={threadKey}
      getItemType={threadType}
      extraData={revealed}
      header={
        <>
          {header}
          {state?.nextBefore ? (
            <View className="items-center">
              <Button variant="gray" size="sm" title="Ver mensagens anteriores" loading={thread.loadingOlder} onPress={() => void thread.loadOlder()} />
            </View>
          ) : null}
        </>
      }
      ListEmptyComponent={empty}
      footer={
        items.length ? (
          <View className="flex-row items-center justify-center gap-2">
            <Icon name="lock" size={16} color="label-2" />
            <Text className="text-footnote text-label-2">Ciclo encerrado: a conversa fica só para leitura.</Text>
          </View>
        ) : null
      }
    />
  );
}

const renderNothing = () => null;

function ProgressRowsSkeleton() {
  return (
    <View>
      {[0, 1, 2].map((index) => (
        <View key={index} className="h-[3.875rem] flex-row items-center gap-3 px-4">
          <Skeleton className="size-9 rounded-full" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3.5 w-1/4" />
          </View>
        </View>
      ))}
    </View>
  );
}

function CycleSkeleton() {
  const posterRadius = usePosterRadius();
  return (
    <View className="gap-6">
      <Card>
        <Skeleton className="aspect-[5/2] w-full rounded-none" />
        <View className="gap-4 p-4">
          <View className="flex-row gap-4">
            <Skeleton className="-mt-14 aspect-[3/4] w-28 shrink-0 self-start" style={{ borderRadius: posterRadius }} />
            <View className="min-w-0 flex-1">
              <View className="h-5 justify-center">
                <Skeleton className="h-3.5 w-1/2" />
              </View>
              <View className="mt-0.5 h-8 justify-center">
                <Skeleton className="h-7 w-4/5" />
              </View>
              <View className="mt-1 h-5 justify-center">
                <Skeleton className="h-3.5 w-2/3" />
              </View>
            </View>
          </View>
          <View className="h-11 flex-row items-center gap-1.5">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="size-9 rounded-full" />
            ))}
          </View>
        </View>
      </Card>
      <Skeleton className="h-[280px] w-full rounded-card" />
      <ClubCard label="Progresso final do clube">
        <View className="h-[38px] justify-center px-4">
          <Skeleton className="h-4 w-1/2" />
        </View>
        <View className="pb-1 pt-2">
          <ProgressRowsSkeleton />
        </View>
      </ClubCard>
    </View>
  );
}

export function CyclePage({ month }: { month: string }) {
  const { club, isDemo, userId } = useApp();
  const { cycles, loaded, failed } = useClubCycle();
  const slug = club?.slug ?? '';
  const shelf = `/c/${slug}?aba=estante`;
  const cycle = cycles.find((item) => item.month === month) ?? null;
  const open = cycle?.status === 'active';
  const art = useCycleArt(month, cycle?.status === 'closed');
  const game = cycle?.game ? { ...cycle.game, ...art.data } : null;
  const progress = useClassProgress(open ? null : game?.id, month, true);
  const finished = game && progress.data?.some((row) => row.user_id === userId && row.status === 'finished') ? [game.id] : [];

  const { holding, hold } = useReveal(!loaded);

  useEffect(() => {
    if (open) go('/clube', { replace: true });
  }, [open]);

  if (open) return <Screen back={shelf}>{null}</Screen>;
  if (failed)
    return (
      <Screen title="Ciclo" back={shelf}>
        <CyclesFailed />
      </Screen>
    );
  if (!loaded || holding)
    return (
      <Screen back={shelf}>
        {hold(<CycleSkeleton />)}
      </Screen>
    );
  if (!cycle || !game)
    return (
      <Screen title="Ciclo" back={shelf}>
        <EmptyState
          icon="calendar-days"
          title="Ciclo não encontrado"
          message="Este ciclo não existe neste clube ou ainda não teve um jogo definido."
          action={<Button title="Ver a estante" onPress={() => go(shelf)} />}
        />
      </Screen>
    );
  const threadId = cycleThreadId(cycle, isDemo);
  const top = (
    <>
      <CycleHero game={game} cycle={cycle} past artPending={art.isLoading} rows={progress.data} />
      <MonthClosingPost month={month} slug={slug} />
      <ClubCard label="Progresso final do clube">
        <View className="px-4 pb-2">
          <ProgressCounts rows={progress.data} />
        </View>
        <View className="pb-1">
          {!progress.data && !progress.error ? <ProgressRowsSkeleton /> : null}
          {bounded(progress.data ?? [], CLUB_MEMBERS_MAX).map((row) => {
            const person = profileOf(row);
            return (
              <ListRow
                key={row.user_id}
                leading={<Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} size={36} />}
                title={row.user_id === userId ? `${person.name} (você)` : person.name}
                subtitle={<ProgressLabel status={row.status} />}
                trailing={row.rating ? <Stars rating={row.rating} size="sm" /> : undefined}
                chevron={false}
                onPress={() => go(linkPath('perfil', { id: row.user_id }))}
              />
            );
          })}
        </View>
      </ClubCard>
    </>
  );
  return (
    <ListScreen title={game.title} back={shelf}>
      {threadId ? (
        <ReadOnlyThread threadId={threadId} finishedGameIds={finished} header={top} />
      ) : (
        <PageList data={NO_THREAD} renderItem={renderNothing} header={top} ListEmptyComponent={<Text className="py-4 text-subhead text-label-2">Este ciclo não teve conversa.</Text>} />
      )}
    </ListScreen>
  );
}
