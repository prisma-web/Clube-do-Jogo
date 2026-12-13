import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { demoThread, threadChangeMatters, type ThreadChange } from '@clube-do-jogo/data';
import {
  appendMessage,
  clubErrorMessage,
  composeBody,
  emptyThread,
  mergeLatestPage,
  optimisticMessage,
  patchMessage,
  prependOlderPage,
  removeMessage,
  replaceMessage,
  sameSpoiler,
  threadNotificationLevelLabels,
  withReaction,
  type MentionPerson,
  type MessageSpoiler,
  type ThreadKind,
  type ThreadMessage,
  type ThreadNotificationLevel,
  type ThreadState,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { writeQuery } from './query-cache';
import { useClientSession } from './session';

export const THREAD_QUERY = { staleTime: 0, refetchOnReconnect: true } as const;
export const THREAD_RELOAD_DELAY_MS = 500;

export function followThread(input: {
  queryClient: QueryClient;
  queryKey: QueryKey;
  subscribe: (onChange: (change: ThreadChange) => void) => () => void;
  edits: () => number;
}): () => void {
  const { queryClient, queryKey, edits } = input;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let dirty = false;
  let stopped = false;
  const request = () => {
    if (running) dirty = true;
    else timer ??= setTimeout(() => void reload(), THREAD_RELOAD_DELAY_MS);
  };
  const reload = async () => {
    timer = undefined;
    running = true;
    dirty = queryClient.isFetching({ queryKey, exact: true }) > 0;
    const seen = edits();
    try {
      await queryClient.refetchQueries({ queryKey, exact: true });
    } catch {
    } finally {
      running = false;
    }
    if (!stopped && (dirty || seen !== edits())) request();
  };
  const stop = input.subscribe((change) => {
    if (threadChangeMatters(change, queryClient.getQueryData<ThreadState>(queryKey)?.messages)) request();
  });
  return () => {
    stopped = true;
    stop();
    clearTimeout(timer);
  };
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
  const version = useRef(0);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const query = useQuery<ThreadState, Error>({
    queryKey: key,
    enabled: !!threadId && session.ready && (!!session.userId || isDemo),
    ...THREAD_QUERY,
    queryFn: async () => {
      if (isDemo) return demoThread(kind, threadId!);
      const page = await dataClient.readThreadPage(kind, threadId!);
      return mergeLatestPage(queryClient.getQueryData<ThreadState>(key), page);
    },
  });

  const read = () => queryClient.getQueryData<ThreadState>(key);
  const write = (update: (state: ThreadState) => ThreadState) => writeQuery<ThreadState>(queryClient, key, (current) => update(current ?? emptyThread()));
  const mutate = (update: (state: ThreadState) => ThreadState) => {
    version.current += 1;
    write(update);
  };
  const fail = (error: unknown, fallback: string) => notify.show({ message: clubErrorMessage(error, fallback), tone: 'error' });

  const keyId = JSON.stringify(key);
  useEffect(() => {
    if (isDemo || !threadId) return;
    return followThread({
      queryClient,
      queryKey: JSON.parse(keyId) as QueryKey,
      subscribe: (onChange) => dataClient.subscribeThread(kind, threadId, onChange),
      edits: () => version.current,
    });
  }, [dataClient, isDemo, keyId, kind, queryClient, threadId]);

  const send = async (text: string, picked: readonly MentionPerson[], replyTo: ThreadMessage | null, spoiler: MessageSpoiler | null = null) => {
    if (!threadId) return false;
    const { body, mentionIds } = composeBody(text, picked);
    if (!body) return false;
    const pending = optimisticMessage({ uuid: session.newId(), kind, threadId, clubId: dataClient.clubId || 'demo', author, body, mentionIds, parent: replyTo, spoiler });
    mutate((current) => appendMessage(current, pending));
    try {
      const saved = isDemo ? { ...pending, id: session.newId() } : await dataClient.postThreadMessage(kind, threadId, body, replyTo?.id ?? null, mentionIds, spoiler);
      mutate((current) => replaceMessage(current, pending.id, saved));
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
      patchMessage(current, message.id, (item) => ({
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
        const saved = await dataClient.editThreadMessage(kind, message.id, body, mentionIds, spoilerChanged ? spoiler : undefined);
        mutate((current) => replaceMessage(current, message.id, saved));
      }
      return true;
    } catch (error) {
      mutate((current) => replaceMessage(current, message.id, message));
      fail(error, 'Não foi possível editar a mensagem. Tente novamente.');
      return false;
    }
  };

  const remove = async (message: ThreadMessage) => {
    const before = read()?.messages ?? [];
    mutate((current) => removeMessage(current, kind, message.id));
    try {
      if (!isDemo) await dataClient.deleteThreadMessage(kind, message.id);
      return true;
    } catch (error) {
      mutate((current) => ({ ...current, messages: before }));
      fail(error, 'Não foi possível apagar a mensagem. Tente novamente.');
      return false;
    }
  };

  const react = async (message: ThreadMessage, emoji: string) => {
    const enabled = !message.reactions.find((reaction) => reaction.emoji === emoji)?.mine;
    mutate((current) => patchMessage(current, message.id, (item) => withReaction(item, emoji, author.id, enabled)));
    try {
      if (!isDemo) await dataClient.setThreadReaction(kind, message.id, emoji, enabled);
    } catch (error) {
      mutate((current) => patchMessage(current, message.id, (item) => withReaction(item, emoji, author.id, !enabled)));
      fail(error, 'Não foi possível reagir. Tente novamente.');
    }
  };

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
    if (!threadId || !current?.nextBefore || loadingOlder || isDemo) return;
    setLoadingOlder(true);
    try {
      const page = await dataClient.readThreadPage(kind, threadId, current.nextBefore);
      write((latest) => prependOlderPage(latest, page));
    } catch (error) {
      fail(error, 'Não foi possível carregar as mensagens anteriores.');
    } finally {
      setLoadingOlder(false);
    }
  };

  return { state: query.data, query, send, edit, remove, react, setLevel, loadOlder, loadingOlder };
}
