import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import * as Clipboard from 'expo-clipboard';
import { KeyboardChatScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useClubMembers, useThread } from '@clube-do-jogo/client';
import {
  messagePreviewText,
  previewText,
  spoilerVisibility,
  THREAD_NOTIFICATION_LEVELS,
  threadDayGroups,
  threadNotificationLevelLabels,
  type ThreadKind,
  type ThreadMessage,
  type ThreadNotificationLevel,
} from '@clube-do-jogo/domain';
import { formatDayHeading } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { BodyGate } from '@/ui/page-entry';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton, useReveal } from '@/ui/feedback';
import { ListRow, ListSection } from '@/ui/list';
import { confirm, toast, type MenuItems } from '@/ui/overlayStore';
import { Sheet } from '@/ui/sheet';
import { Composer, type Candidate } from './Composer';
import { MessageBubble, type BubbleActions } from './MessageBubble';

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥'] as const;
const NEAR_END = 140;

type Row = { type: 'day'; key: string; label: string } | { type: 'message'; key: string; message: ThreadMessage; first: boolean };

function useMinuteTick() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function ConversationSkeleton() {
  return (
    <View accessibilityLabel="Carregando a conversa" className="flex-1 justify-end gap-4 px-4 pb-3 pt-2">
      {(
        [
          ['w-2/3', false],
          ['w-1/2', false],
          ['w-3/5', true],
          ['w-2/5', false],
        ] as const
      ).map(([width, mine], index) => (
        <View key={index} className={`flex-row items-start gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
          {!mine ? <Skeleton className="size-8 rounded-full" /> : null}
          <Skeleton className={`h-11 rounded-card ${width}`} />
        </View>
      ))}
    </View>
  );
}

export function threadMenu(level: ThreadNotificationLevel, custom: boolean, clubDefault: ThreadNotificationLevel, onChange: (level: ThreadNotificationLevel) => void): MenuItems {
  return [
    { label: 'Notificações desta conversa' },
    ...THREAD_NOTIFICATION_LEVELS.map((option) => ({ title: option.label, checked: option.level === level, onPress: () => onChange(option.level) })),
    { label: custom ? `Padrão do clube: ${threadNotificationLevelLabels[clubDefault]}.` : 'Você está usando o padrão do clube.' },
  ];
}

function MessageSheet({ message, myId, canWrite, canDelete, onClose, onReact, onReply, onEdit, onDelete }: {
  message: ThreadMessage | null;
  myId: string;
  canWrite: boolean;
  canDelete: boolean;
  onClose: () => void;
  onReact: (message: ThreadMessage, emoji: string) => void;
  onReply: (message: ThreadMessage) => void;
  onEdit: (message: ThreadMessage) => void;
  onDelete: (message: ThreadMessage) => void;
}) {
  const [shown, setShown] = useState(message);
  if (message && message !== shown) setShown(message);
  const target = message ?? shown;
  const run = (action: (message: ThreadMessage) => void) => () => {
    if (!target) return;
    onClose();
    action(target);
  };
  const copy = async (item: ThreadMessage) => {
    try {
      await Clipboard.setStringAsync(previewText(item.body, 4000));
      toast({ message: 'Texto copiado' });
    } catch {
      toast({ message: 'Não foi possível copiar.', tone: 'error' });
    }
  };
  return (
    <Sheet open={!!message} onClose={onClose} title="Mensagem" description={target ? messagePreviewText(target, 80) : undefined}>
      {target ? (
        <View className="gap-4 pt-1">
          {canWrite ? (
            <View accessibilityLabel="Reagir" className="flex-row justify-between">
              {QUICK_REACTIONS.map((emoji) => {
                const reacted = target.reactions.some((reaction) => reaction.emoji === emoji && reaction.mine);
                return (
                  <Press
                    key={emoji}
                    feedback="scale"
                    label={`${reacted ? 'Remover reação' : 'Reagir com'} ${emoji}`}
                    accessibilityState={{ selected: reacted }}
                    onPress={run((item) => onReact(item, emoji))}
                    className={`size-12 items-center justify-center rounded-full ${reacted ? 'bg-accent-soft' : 'bg-fill-4'}`}
                  >
                    <Text className="text-title2" style={{ lineHeight: 30 }}>
                      {emoji}
                    </Text>
                  </Press>
                );
              })}
            </View>
          ) : null}
          <ListSection>
            {canWrite ? <ListRow leading={<Icon name="corner-up-left" size={20} />} title="Responder" chevron={false} onPress={run(onReply)} /> : null}
            <ListRow leading={<Icon name="copy" size={20} />} title="Copiar texto" chevron={false} onPress={run((item) => void copy(item))} />
            {canWrite && target.user_id === myId ? <ListRow leading={<Icon name="pencil" size={20} />} title="Editar" chevron={false} onPress={run(onEdit)} /> : null}
            {canWrite && canDelete ? <ListRow leading={<Icon name="trash-2" size={20} color="sys-red" />} title="Apagar" destructive chevron={false} onPress={run(onDelete)} /> : null}
          </ListSection>
        </View>
      ) : null}
    </Sheet>
  );
}

export function Conversation({ kind, threadId, readOnly = false, readOnlyNote = 'Esta conversa está encerrada e fica só para leitura.', header, emptyMessage = 'Seja a primeira pessoa a comentar.', placeholder, autoFocus = false, viewerFinishedGameIds }: {
  kind: ThreadKind;
  threadId: string | null;
  readOnly?: boolean;
  readOnlyNote?: string;
  header: (menu: MenuItems | null) => ReactNode;
  emptyMessage?: string;
  placeholder?: string;
  autoFocus?: boolean;
  viewerFinishedGameIds?: readonly string[];
}) {
  const { userId, profile, isAdmin } = useApp();
  const { bottom } = useSafeAreaInsets();
  const myId = userId ?? '';
  const thread = useThread(kind, threadId, { id: myId, name: profile?.name || 'Você', avatar_url: profile?.avatar_url ?? null, avatar_crop: profile?.avatar_crop ?? null });
  const { state, react } = thread;
  const membersQuery = useClubMembers(false);
  const members: Candidate[] = (membersQuery.data ?? []).filter((member) => member.status === 'active').map((member) => ({ id: member.user_id, name: member.name, avatar_url: member.avatar_url, avatar_crop: member.avatar_crop }));
  const now = useMinuteTick();
  const list = useRef<FlashListRef<Row>>(null);
  const [replyTo, setReplyTo] = useState<ThreadMessage | null>(null);
  const [editing, setEditing] = useState<ThreadMessage | null>(null);
  const [focusSignal, setFocusSignal] = useState(autoFocus ? 1 : 0);
  const [opened, setOpened] = useState<ThreadMessage | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());
  const [unseen, setUnseen] = useState(0);
  const pinned = useRef(true);
  const seen = useRef<{ ids: Set<string>; last: string | null } | null>(null);
  const viewer = { userId: myId || null, finishedGameIds: new Set(viewerFinishedGameIds ?? []) };
  const messages = state?.messages;

  const rows: Row[] = [];
  for (const { items, newDay } of threadDayGroups(messages ?? [])) {
    if (newDay) rows.push({ type: 'day', key: `day-${items[0].id}`, label: formatDayHeading(items[0].created_at, new Date(now)) });
    items.forEach((message, index) => rows.push({ type: 'message', key: message.id, message, first: index === 0 }));
  }

  useEffect(() => {
    if (!messages) return;
    const previous = seen.current;
    seen.current = { ids: new Set(messages.map((message) => message.id)), last: messages[messages.length - 1]?.id ?? null };
    if (!previous || previous.last === seen.current.last) return;
    const added = messages.filter((message) => !previous.ids.has(message.id));
    if (!added.length) return;
    if (added.some((message) => message.user_id === myId) || pinned.current) {
      pinned.current = true;
      requestAnimationFrame(() => list.current?.scrollToEnd({ animated: true }));
    } else setUnseen((count) => count + added.length);
  }, [messages, myId]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    pinned.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < NEAR_END;
    if (pinned.current && unseen) setUnseen(0);
  };

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      if (pinned.current) list.current?.scrollToEnd({ animated: true });
    });
    return () => shown.remove();
  }, []);

  const shownRows = useRef(rows);
  useEffect(() => {
    shownRows.current = rows;
  });
  const jumpTo = (id: string) => {
    const index = shownRows.current.findIndex((row) => row.key === id);
    if (index < 0) {
      toast({ message: 'A mensagem original está mais acima. Carregue as anteriores para vê-la.' });
      return;
    }
    list.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
    setHighlighted(id);
    setTimeout(() => setHighlighted((current) => (current === id ? null : current)), 1600);
  };

  const actions: BubbleActions = {
    onOpen: (message) => {
      haptic.lift();
      Keyboard.dismiss();
      setOpened(message);
    },
    onReact: (message, emoji) => {
      haptic.tick();
      void react(message, emoji);
    },
    onJump: jumpTo,
    onReveal: (id) => setRevealed((current) => new Set(current).add(id)),
  };

  const remove = async (message: ThreadMessage) => {
    const yes = await confirm({
      title: 'Apagar esta mensagem?',
      message: kind === 'cycle' ? 'Ela some para todo o clube, junto com as respostas a ela. Não dá para desfazer.' : 'Ela some para todo o clube. Não dá para desfazer.',
      confirm: 'Apagar',
      destructive: true,
    });
    if (!yes) return;
    if (replyTo?.id === message.id) setReplyTo(null);
    if (editing?.id === message.id) setEditing(null);
    void thread.remove(message);
  };

  const canWrite = !readOnly && !!threadId;
  const pending = !state && !thread.query.isError;
  const { holding, hold } = useReveal(pending);
  const menu = state ? threadMenu(state.level, state.levelCustom, state.clubDefault, (level) => void thread.setLevel(level)) : null;
  const renderScroll = (props: ScrollViewProps) => <KeyboardChatScrollView {...props} offset={bottom} keyboardLiftBehavior="whenAtEnd" />;

  return (
    <View className="flex-1">
      {header(menu)}
      <View className="flex-1">
        <BodyGate>
          {holding ? (
            hold(<ConversationSkeleton />)
          ) : !state ? (
            <EmptyState
              icon="cloud-off"
              title="Não foi possível carregar a conversa"
              message={thread.query.error?.message}
              action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void thread.query.refetch()} />}
            />
          ) : state.messages.length === 0 ? (
            <EmptyState icon="message-circle" title="Nenhuma mensagem ainda" message={readOnly ? undefined : emptyMessage} />
          ) : (
            <FlashList
              ref={list}
              data={rows}
              keyExtractor={(row) => row.key}
              getItemType={(row) => row.type}
              renderScrollComponent={renderScroll}
              maintainVisibleContentPosition={{ startRenderingFromBottom: true, autoscrollToBottomThreshold: 0.2, autoscrollToTopThreshold: 0 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              onScroll={onScroll}
              scrollEventThrottle={32}
              contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 }}
              accessibilityLabel="Mensagens"
              ListHeaderComponent={
                state.nextBefore ? (
                  <View className="mb-3 items-center">
                    <Button variant="gray" size="sm" title="Ver mensagens anteriores" loading={thread.loadingOlder} onPress={() => void thread.loadOlder()} />
                  </View>
                ) : null
              }
              renderItem={({ item }) =>
                item.type === 'day' ? (
                  <View className="my-3 items-center">
                    <View className="rounded-button bg-fill-3 px-3 py-1">
                      <Text className="text-caption font-medium text-label-2">{item.label}</Text>
                    </View>
                  </View>
                ) : (
                  <MessageBubble
                    message={item.message}
                    myId={myId}
                    first={item.first}
                    canWrite={canWrite}
                    highlighted={highlighted === item.message.id}
                    spoiler={
                      revealed.has(item.message.id)
                        ? item.message.spoiler
                          ? 'revealed'
                          : 'plain'
                        : spoilerVisibility({ spoiler: item.message.spoiler ? { hint: item.message.spoiler_hint ?? null } : null, user_id: item.message.user_id, game_id: item.message.game_id ?? '' }, viewer)
                    }
                    actions={actions}
                  />
                )
              }
            />
          )}
        </BodyGate>
        {unseen > 0 ? (
          <View pointerEvents="box-none" className="absolute inset-x-0 bottom-2 items-center">
            <Press
              feedback="scale"
              label={unseen === 1 ? 'Nova mensagem' : `${unseen} novas mensagens`}
              onPress={() => {
                pinned.current = true;
                setUnseen(0);
                list.current?.scrollToEnd({ animated: true });
              }}
              className="min-h-11 flex-row items-center gap-1.5 rounded-button border-hairline border-glass-edge bg-glass px-4"
            >
              <Text className="text-subhead font-semibold text-accent-text">{unseen === 1 ? 'Nova mensagem' : `${unseen} novas mensagens`}</Text>
              <Icon name="arrow-down" size={16} strokeWidth={2.4} color="accent-text" />
            </Press>
          </View>
        ) : null}
      </View>
      {canWrite ? (
        <KeyboardStickyView offset={{ closed: 0, opened: bottom }}>
          <View className="px-3 pt-2" style={{ paddingBottom: bottom + 8 }}>
            <Composer
              draftKey={`${kind}:${threadId}`}
              members={members}
              myId={myId}
              replyTo={replyTo}
              editing={editing}
              onCancelReply={() => setReplyTo(null)}
              onCancelEdit={() => setEditing(null)}
              onSend={(text, picked, spoiler) => {
                const parent = replyTo;
                setReplyTo(null);
                pinned.current = true;
                return thread.send(text, picked, parent, spoiler);
              }}
              onEdit={thread.edit}
              placeholder={placeholder}
              focusSignal={focusSignal}
            />
          </View>
        </KeyboardStickyView>
      ) : state ? (
        <View className="flex-row items-center justify-center gap-2 px-4 pt-4" style={{ paddingBottom: bottom + 16 }}>
          <Icon name="lock" size={16} color="label-2" />
          <Text className="text-footnote text-label-2">{readOnlyNote}</Text>
        </View>
      ) : null}
      <MessageSheet
        message={opened}
        myId={myId}
        canWrite={canWrite}
        canDelete={!!opened && (opened.user_id === myId || isAdmin)}
        onClose={() => setOpened(null)}
        onReact={actions.onReact}
        onReply={(message) => {
          setEditing(null);
          setReplyTo(message);
          setFocusSignal((value) => value + 1);
        }}
        onEdit={(message) => {
          setReplyTo(null);
          setEditing(message);
          setFocusSignal((value) => value + 1);
        }}
        onDelete={(message) => void remove(message)}
      />
    </View>
  );
}
