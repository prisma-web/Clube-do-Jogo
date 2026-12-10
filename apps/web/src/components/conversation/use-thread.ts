"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useClub } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";
import { demoThread, threadChangeMatters, threadTables, uniqueTopic, queryKeys } from "@clube-do-jogo/data";
import { subscribeChannel } from "@/lib/realtime";
import { errorText } from "@/lib/club-rpc";
import {
  appendMessage,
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
} from "@clube-do-jogo/domain";
import {
  deleteThreadMessage,
  editThreadMessage,
  fetchThreadPage,
  postThreadMessage,
  setThreadLevel,
  setThreadReaction,
} from "@/lib/conversation";

async function webDemoThread(kind: ThreadKind, threadId: string): Promise<ThreadState> {
  const { demoComments } = await import("@/lib/demo-data");
  return demoThread(kind, threadId, demoComments);
}

export function useThread(kind: ThreadKind, threadId: string | null) {
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { user, profile, isDemo } = useApp();
  const toast = useToast();
  const myId = user?.id || "";
  const key = queryKeys.thread(kind, threadId || "none");
  const known = useRef<{ key: string; data: ThreadState | undefined }>({ key, data: undefined });
  const localVersion = useRef(0);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const query = useStaleQuery<ThreadState>(
    key,
    async () => {
      if (isDemo) return webDemoThread(kind, threadId!);
      const page = await fetchThreadPage(supabase, kind, threadId!);
      return mergeLatestPage(known.current.key === key ? known.current.data : undefined, page);
    },
    Boolean(threadId),
    { staleTime: 0, isEmpty: (state) => state.messages.length === 0 },
  );
  const { data: state, setData } = query;
  useEffect(() => {
    known.current = { key, data: state };
  }, [key, state]);

  const mutate = useCallback(
    (update: (state: ThreadState) => ThreadState) => {
      localVersion.current += 1;
      setData((current) => update(current || emptyThread()));
    },
    [setData],
  );

  const fail = useCallback(
    (error: unknown, fallback: string) => toast.show({ message: errorText(error, fallback), tone: "error" }),
    [toast],
  );

  const reloadTimer = useRef<number | undefined>(undefined);
  const scheduleReload = useRef<(delay: number) => void>(() => {});
  const reloadLatest = useCallback(async () => {
    if (isDemo || !threadId) return;
    const version = localVersion.current;
    try {
      const page = await fetchThreadPage(supabase, kind, threadId);
      if (version !== localVersion.current) return scheduleReload.current(150);
      setData((current) => mergeLatestPage(current, page));
    } catch {
    }
  }, [isDemo, kind, setData, supabase, threadId]);
  useEffect(() => {
    scheduleReload.current = (delay) => {
      window.clearTimeout(reloadTimer.current);
      reloadTimer.current = window.setTimeout(() => void reloadLatest(), delay);
    };
  }, [reloadLatest]);

  useEffect(() => {
    if (isDemo || !threadId || !clubId) return;
    const schedule = () => scheduleReload.current(120);
    const tables = threadTables(kind, clubId, threadId);
    const onChange = (payload: { eventType: string; old: Record<string, unknown> }) => {
      if (threadChangeMatters(payload, known.current.data?.messages)) schedule();
    };
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase
        .channel(uniqueTopic(`thread:${kind}:${threadId}`))
        .on("postgres_changes", { event: "*", schema: "public", table: tables.messages, filter: tables.messageFilter }, onChange)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: tables.reactions, filter: tables.reactionFilter },
          onChange,
        ),
    );
    const onVisible = () => {
      if (document.visibilityState === "visible") schedule();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", schedule);
    return () => {
      unsubscribe();
      window.clearTimeout(reloadTimer.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", schedule);
    };
  }, [clubId, isDemo, kind, supabase, threadId]);

  const author = useMemo<ThreadMessage["author"]>(
    () => ({
      id: myId,
      name: profile?.name || "Você",
      avatar_url: profile?.avatar_url || null,
      avatar_crop: profile?.avatar_crop || null,
    }),
    [myId, profile],
  );

  const send = useCallback(
    async (text: string, picked: readonly MentionPerson[], replyTo: ThreadMessage | null, spoiler: MessageSpoiler | null = null) => {
      if (!threadId) return false;
      const { body, mentionIds } = composeBody(text, picked);
      if (!body) return false;
      const pending = optimisticMessage({
        uuid: crypto.randomUUID(),
        kind,
        threadId,
        clubId: clubId || "demo",
        author,
        body,
        mentionIds,
        parent: replyTo,
        spoiler,
      });
      mutate((current) => appendMessage(current, pending));
      try {
        const saved = isDemo
          ? { ...pending, id: crypto.randomUUID() }
          : await postThreadMessage(supabase, kind, threadId, body, replyTo?.id ?? null, mentionIds, spoiler);
        mutate((current) => replaceMessage(current, pending.id, saved));
        return true;
      } catch (error) {
        mutate((current) => ({
          ...current,
          messages: current.messages.filter((message) => message.id !== pending.id),
        }));
        fail(error, "Não foi possível enviar a mensagem. Tente novamente.");
        return false;
      }
    },
    [author, clubId, fail, isDemo, kind, mutate, supabase, threadId],
  );

  const edit = useCallback(
    async (message: ThreadMessage, text: string, picked: readonly MentionPerson[], spoiler: MessageSpoiler | null = null) => {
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
          const saved = await editThreadMessage(supabase, kind, message.id, body, mentionIds, spoilerChanged ? spoiler : undefined);
          mutate((current) => replaceMessage(current, message.id, saved));
        }
        return true;
      } catch (error) {
        mutate((current) => replaceMessage(current, message.id, message));
        fail(error, "Não foi possível editar a mensagem. Tente novamente.");
        return false;
      }
    },
    [fail, isDemo, kind, mutate, supabase],
  );

  const remove = useCallback(
    async (message: ThreadMessage) => {
      const before = known.current.data?.messages || [];
      mutate((current) => removeMessage(current, kind, message.id));
      try {
        if (!isDemo) await deleteThreadMessage(supabase, kind, message.id);
        return true;
      } catch (error) {
        mutate((current) => ({ ...current, messages: before }));
        fail(error, "Não foi possível apagar a mensagem. Tente novamente.");
        return false;
      }
    },
    [fail, isDemo, kind, mutate, supabase],
  );

  const react = useCallback(
    async (message: ThreadMessage, emoji: string) => {
      const enabled = !message.reactions.find((reaction) => reaction.emoji === emoji)?.mine;
      mutate((current) => patchMessage(current, message.id, (item) => withReaction(item, emoji, myId, enabled)));
      try {
        if (!isDemo) await setThreadReaction(supabase, kind, message.id, emoji, enabled);
      } catch (error) {
        mutate((current) => patchMessage(current, message.id, (item) => withReaction(item, emoji, myId, !enabled)));
        fail(error, "Não foi possível reagir. Tente novamente.");
      }
    },
    [fail, isDemo, kind, mutate, myId, supabase],
  );

  const applyLevel = useCallback(
    async (level: ThreadNotificationLevel, custom = true) => {
      const previous = known.current.data;
      if (!threadId || !previous) return false;
      mutate((current) => ({ ...current, level, levelCustom: custom }));
      try {
        if (!isDemo) await setThreadLevel(supabase, kind, threadId, custom ? level : null);
        return true;
      } catch (error) {
        mutate((current) => ({ ...current, level: previous.level, levelCustom: previous.levelCustom }));
        fail(error, "Não foi possível mudar as notificações desta conversa.");
        return false;
      }
    },
    [fail, isDemo, kind, mutate, supabase, threadId],
  );

  const setLevel = useCallback(
    async (level: ThreadNotificationLevel) => {
      const previous = known.current.data;
      if (!previous || previous.level === level) return;
      if (await applyLevel(level))
        toast.show({
          message: `Notificações: ${threadNotificationLevelLabels[level]}`,
          undo: () => void applyLevel(previous.level, previous.levelCustom),
        });
    },
    [applyLevel, toast],
  );

  const loadOlder = useCallback(async () => {
    const current = known.current.data;
    if (!threadId || !current?.nextBefore || loadingOlder || isDemo) return;
    setLoadingOlder(true);
    try {
      const page = await fetchThreadPage(supabase, kind, threadId, current.nextBefore);
      setData((latest) => prependOlderPage(latest || emptyThread(), page));
    } catch (error) {
      fail(error, "Não foi possível carregar as mensagens anteriores.");
    } finally {
      setLoadingOlder(false);
    }
  }, [fail, isDemo, kind, loadingOlder, setData, supabase, threadId]);

  return {
    state,
    status: query.status,
    error: query.error,
    refresh: query.refresh,
    myId,
    send,
    edit,
    remove,
    react,
    setLevel,
    loadOlder,
    loadingOlder,
  };
}

