import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useClassProgress, useThread } from '@clube-do-jogo/client';
import { spoilerVisibility, threadDayGroups, type ThreadMessage } from '@clube-do-jogo/domain';
import { formatDayHeading } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { ListRow } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { Stars } from '@/ui/rating';
import { Screen } from '@/ui/screen';
import { MessageBubble, type BubbleActions } from './conversation/MessageBubble';
import { cycleThreadId } from './ConversationPage';
import { CycleHero } from './CycleHero';
import { MonthClosingPost } from './MonthClosing';
import { ClubCard } from './ClubCard';
import { ProgressCounts, ProgressLabel, profileOf } from './ProgressBits';
import { useClubCycle } from './use-club-cycle';

function ReadOnlyThread({ threadId, finishedGameIds }: { threadId: string; finishedGameIds: readonly string[] }) {
  const { userId, profile } = useApp();
  const myId = userId ?? '';
  const thread = useThread('cycle', threadId, { id: myId, name: profile?.name || 'Você', avatar_url: profile?.avatar_url ?? null, avatar_crop: profile?.avatar_crop ?? null });
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());
  const viewer = { userId: myId || null, finishedGameIds: new Set(finishedGameIds) };
  const state = thread.state;
  const actions: BubbleActions = {
    onOpen: () => {},
    onReact: () => {},
    onJump: () => {},
    onReveal: (id) => setRevealed((current) => new Set(current).add(id)),
  };
  const spoiler = (message: ThreadMessage) =>
    revealed.has(message.id)
      ? message.spoiler
        ? 'revealed'
        : 'plain'
      : spoilerVisibility({ spoiler: message.spoiler ? { hint: message.spoiler_hint ?? null } : null, user_id: message.user_id, game_id: message.game_id ?? '' }, viewer);
  if (!state) {
    if (thread.query.isError)
      return <EmptyState icon="cloud-off" title="Não foi possível carregar a conversa" action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void thread.query.refetch()} />} />;
    return (
      <View className="gap-3">
        <Skeleton className="h-11 w-2/3 rounded-card" />
        <Skeleton className="h-11 w-1/2 rounded-card" />
      </View>
    );
  }
  if (!state.messages.length) return <EmptyState icon="message-circle" title="Nenhuma mensagem ainda" message="Ninguém escreveu na conversa deste ciclo." />;
  return (
    <View accessibilityLabel="Mensagens">
      {state.nextBefore ? (
        <View className="mb-3 items-center">
          <Button variant="gray" size="sm" title="Ver mensagens anteriores" loading={thread.loadingOlder} onPress={() => void thread.loadOlder()} />
        </View>
      ) : null}
      {threadDayGroups(state.messages).map(({ items, newDay }) => (
        <View key={items[0].id}>
          {newDay ? (
            <View className="my-3 items-center">
              <View className="rounded-button bg-fill-3 px-3 py-1">
                <Text className="text-caption font-medium text-label-2">{formatDayHeading(items[0].created_at)}</Text>
              </View>
            </View>
          ) : null}
          {items.map((message, index) => (
            <MessageBubble key={message.id} message={message} myId={myId} first={index === 0} canWrite={false} highlighted={false} spoiler={spoiler(message)} actions={actions} />
          ))}
        </View>
      ))}
      <View className="mt-4 flex-row items-center justify-center gap-2">
        <Icon name="lock" size={16} color="label-2" />
        <Text className="text-footnote text-label-2">Ciclo encerrado: a conversa fica só para leitura.</Text>
      </View>
    </View>
  );
}

export function CyclePage({ month }: { month: string }) {
  const { club, isDemo, userId } = useApp();
  const { cycles, loaded } = useClubCycle();
  const slug = club?.slug ?? '';
  const shelf = `/c/${slug}?aba=estante`;
  const cycle = cycles.find((item) => item.month === month) ?? null;
  const open = cycle?.status === 'active';
  const game = cycle?.game ?? null;
  const progress = useClassProgress(open ? null : game?.id, month, true);
  const finished = game && progress.data?.some((row) => row.user_id === userId && row.status === 'finished') ? [game.id] : [];

  useEffect(() => {
    if (open) go('/clube', { replace: true });
  }, [open]);

  if (open || !loaded) return <Screen back={shelf}>{null}</Screen>;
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
  return (
    <Screen title={game.title} back={shelf}>
      <CycleHero game={game} cycle={cycle} past rows={progress.data} />
      <MonthClosingPost month={month} slug={slug} />
      <ClubCard label="Progresso final do clube">
        <View className="px-4 pb-2">
          <ProgressCounts rows={progress.data} />
        </View>
        <View className="pb-1">
          {(progress.data ?? []).map((row) => {
            const person = profileOf(row);
            return (
              <ListRow
                key={row.user_id}
                leading={<Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} size={36} />}
                title={row.user_id === userId ? `${person.name} (você)` : person.name}
                subtitle={<ProgressLabel status={row.status} />}
                trailing={row.rating ? <Stars rating={row.rating} size="sm" /> : undefined}
                chevron={false}
                onPress={() => go(`/perfil/${row.user_id}`)}
              />
            );
          })}
        </View>
      </ClubCard>
      <View accessibilityLabel="Conversa do ciclo">
        {threadId ? <ReadOnlyThread threadId={threadId} finishedGameIds={finished} /> : <Text className="py-4 text-subhead text-label-2">Este ciclo não teve conversa.</Text>}
      </View>
    </Screen>
  );
}
