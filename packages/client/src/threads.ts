import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { demoThread, THREAD_READ_LIMIT } from '@clube-do-jogo/data';
import {
  appendMessage,
  clubErrorMessage,
  composeBody,
  emptyThread,
  mergeLatestPage,
  messagesBeyondPage,
  optimisticMessage,
  patchMessage,
  prependOlderPage,
  removeMessage,
  sameSpoiler,
  settleMessage,
  threadNotificationLevelLabels,
  withReaction,
  type MentionPerson,
  type MessageSpoiler,
  type ThreadKind,
  type ThreadMessage,
  type ThreadMessagesPage,
  type ThreadNotificationLevel,
  type ThreadState,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { writeQuery } from './query-cache';
import { useClientSession } from './session';
import { keepThreadIdentity, shareThreadSync, type ThreadSync } from './thread-sync';

export const THREAD_QUERY = { staleTime: 0, refetchOnReconnect: true, structuralSharing: keepThreadIdentity } as const;

export async function readLatest(
  loaded: () => ThreadState | undefined,
  readPage: () => Promise<ThreadMessagesPage>,
  readMessages: (ids: readonly string[]) => Promise<ThreadMessage[]>,
): Promise<ThreadState> {
  const page = await readPage();
  const asked = messagesBeyondPage(loaded(), page).map((message) => message.id);
  const chunks = Array.from({ length: Math.ceil(asked.length / THREAD_READ_LIMIT) }, (_, index) => asked.slice(index * THREAD_READ_LIMIT, (index + 1) * THREAD_READ_LIMIT));
  const items = await Promise.all(chunks.map(readMessages));
  return mergeLatestPage(loaded(), page, { asked, items: items.flat() });
}

export function rereadThreads(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] === 'club' && queryKey.includes('thread') });
}

export interface ThreadAuthor {
  id: string;
  name: string;
  avatar_url: string | null;
  avatar_crop: ThreadMessage['author']['avatar_crop'];
}

export function useThread(kind: ThreadKind, threadId: string | null, author: ThreadAuthor) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const { dataClient, isDemo, notify } = session;
  const key = keys.thread(session, kind, threadId ?? 'none');
  const sync = useRef<ThreadSync | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const query = useQuery<ThreadState, Error>({
    queryKey: key,
    enabled: !!threadId && session.ready && (!!session.userId || isDemo),
    ...THREAD_QUERY,
    queryFn: async () => {
      if (isDemo) return demoThread(kind, threadId!);
      return readLatest(read, () => dataClient.readThreadPage(kind, threadId!), (ids) => dataClient.readThreadMessages(kind, threadId!, ids));
    },
  });

  const read = () => queryClient.getQueryData<ThreadState>(key);
  const mutate = (update: (state: ThreadState) => ThreadState) => {
    const interrupts = queryClient.isFetching({ queryKey: key, exact: true }) > 0;
    writeQuery<ThreadState>(queryClient, key, (current) => update(current ?? emptyThread()));
    if (interrupts) sync.current?.reconcile();
  };
  const whileWriting = <T,>(id: string, task: () => Promise<T>) => (sync.current ? sync.current.whileWriting(id, task) : task());
  const fail = (error: unknown, fallback: string) => notify.show({ message: clubErrorMessage(error, fallback), tone: 'error' });

  const keyId = JSON.stringify(key);
  useEffect(() => {
    if (isDemo || !threadId) return;
    const { sync: live, release } = shareThreadSync({
      queryClient,
      queryKey: JSON.parse(keyId) as QueryKey,
      read: (ids) => dataClient.readThreadMessages(kind, threadId, ids),
      subscribe: (onChange, onStatus) => dataClient.subscribeThread(kind, threadId, onChange, onStatus),
    });
    sync.current = live;
    return () => {
      sync.current = null;
      release();
    };
  }, [dataClient, isDemo, keyId, kind, queryClient, threadId]);

  const send = async (text: string, picked: readonly MentionPerson[], replyTo: ThreadMessage | null, spoiler: MessageSpoiler | null = null) => {
    if (!threadId) return false;
    const { body, mentionIds } = composeBody(text, picked);
    if (!body) return false;
    const pending = optimisticMessage({ uuid: session.newId(), kind, threadId, clubId: dataClient.clubId || 'demo', author, body, mentionIds, parent: replyTo, spoiler });
    mutate((current) => appendMessage(current, pending));
    try {
      const saved = isDemo ? { ...pending, id: session.newId() } : await dataClient.postThreadMessage(kind, threadId, body, replyTo?.id ?? null, mentionIds, spoiler);
      mutate((current) => settleMessage(current, pending.id, saved));
      return true;
    } catch (error) {
      mutate((current) => ({ ...current, messages: current.messages.filter((message) => message.id !== pending.id) }));
      fail(error, 'Não foi possível enviar a mensagem. Tente novamente.');
      return false;
    }
  };

  const edit = async (message: ThreadMessage, text: string, picked: readonly MentionPerson[], spoiler: MessageSpoiler | null = null) => {
    const { body, mentionIds } = composeBody(text, picked);
    if (!body) return false;
    const spoilerChanged = !sameSpoiler(message, spoiler);
    if (body === message.body && !spoilerChanged) return true;
    mutate((current) =>
      patchMessage(current, message.id, (item) => item.deleted_at ? item : ({
        ...item,
        body,
        mentioned_user_ids: mentionIds,
        edited_at: new Date().toISOString(),
        spoiler: Boolean(spoiler),
        spoiler_hint: spoiler?.hint?.trim() || null,
      })),
    );
    try {
      if (!isDemo) {
        await whileWriting(message.id, async () => {
          const saved = await dataClient.editThreadMessage(kind, message.id, body, mentionIds, spoilerChanged ? spoiler : undefined);
          mutate((current) => patchMessage(current, message.id, () => saved));
        });
      }
      return true;
    } catch (error) {
      mutate((current) =>
        patchMessage(current, message.id, (item) =>
          item.deleted_at
            ? item
            : { ...item, body: message.body, mentioned_user_ids: message.mentioned_user_ids, edited_at: message.edited_at, spoiler: message.spoiler, spoiler_hint: message.spoiler_hint },
        ),
      );
      sync.current?.reconcile();
      fail(error, 'Não foi possível editar a mensagem. Tente novamente.');
      return false;
    }
  };

  const remove = async (message: ThreadMessage) => {
    const before = read() ?? emptyThread();
    mutate((current) => removeMessage(current, kind, message.id));
    try {
      if (!isDemo) await whileWriting(message.id, () => dataClient.deleteThreadMessage(kind, message.id));
      return true;
    } catch (error) {
      mutate((current) => ({ ...current, messages: before.messages, removed: before.removed }));
      sync.current?.reconcile();
      fail(error, 'Não foi possível apagar a mensagem. Tente novamente.');
      return false;
    }
  };

  const applyReaction = async (message: ThreadMessage, emoji: string) => {
    const enabled = !message.reactions.find((reaction) => reaction.emoji === emoji)?.mine;
    mutate((current) => patchMessage(current, message.id, (item) => withReaction(item, emoji, author.id, enabled)));
    try {
      if (!isDemo) await whileWriting(message.id, () => dataClient.setThreadReaction(kind, message.id, emoji, enabled));
    } catch (error) {
      mutate((current) => patchMessage(current, message.id, (item) => withReaction(item, emoji, author.id, !enabled)));
      fail(error, 'Não foi possível reagir. Tente novamente.');
    }
  };
  const latestReaction = useRef(applyReaction);
  useEffect(() => {
    latestReaction.current = applyReaction;
  });
  const react = useCallback((message: ThreadMessage, emoji: string) => latestReaction.current(message, emoji), []);

  const applyLevel = async (level: ThreadNotificationLevel, custom = true) => {
    const previous = read();
    if (!threadId || !previous) return false;
    mutate((current) => ({ ...current, level, levelCustom: custom }));
    try {
      if (!isDemo) await dataClient.setThreadLevel(kind, threadId, custom ? level : null);
      return true;
    } catch (error) {
      mutate((current) => ({ ...current, level: previous.level, levelCustom: previous.levelCustom }));
      fail(error, 'Não foi possível mudar as notificações desta conversa.');
      return false;
    }
  };

  const setLevel = async (level: ThreadNotificationLevel) => {
    const previous = read();
    if (!previous || previous.level === level) return;
    if (await applyLevel(level)) notify.show({ message: `Notificações: ${threadNotificationLevelLabels[level]}`, undo: () => void applyLevel(previous.level, previous.levelCustom) });
  };

  const loadOlder = async () => {
    const current = read();
    const cursor = current?.nextBefore;
    if (!threadId || !cursor || loadingOlder || isDemo) return;
    setLoadingOlder(true);
    const readOlder = async () => {
      const page = await dataClient.readThreadPage(kind, threadId, cursor);
      queryClient.setQueryData<ThreadState>(key, (latest) => latest && prependOlderPage(latest, page, cursor));
    };
    try {
      await (sync.current ? sync.current.whilePaused(readOlder) : readOlder());
    } catch (error) {
      fail(error, 'Não foi possível carregar as mensagens anteriores.');
    } finally {
      setLoadingOlder(false);
    }
  };

  return { state: query.data, query, send, edit, remove, react, setLevel, loadOlder, loadingOlder };
}
