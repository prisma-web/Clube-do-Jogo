"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useClub } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";
import { subscribeChannel } from "@/lib/realtime";
import { errorText } from "@/lib/club-rpc";
import {
  appendMessage,
  composeBody,
  deleteThreadMessage,
  editThreadMessage,
  emptyThread,
  fetchThreadPage,
  mergeLatestPage,
  optimisticMessage,
  patchMessage,
  postThreadMessage,
  prependOlderPage,
  removeMessage,
  replaceMessage,
  setThreadLevel,
  setThreadReaction,
  threadKey,
  withReaction,
  type MentionPerson,
  type ThreadKind,
  type ThreadMessage,
  type ThreadNotificationLevel,
  type ThreadState,
} from "@/lib/conversation";

const LEVEL_LABELS: Record<ThreadNotificationLevel, string> = {
  all: "Todas as mensagens",
  replies: "Respostas e menções",
  mentions: "Só menções",
  muted: "Silenciada",
};

/** The demo club has no backend: its sample comments become a local, editable conversation. */
async function demoThread(kind: ThreadKind, threadId: string): Promise<ThreadState> {
  const { demoComments } = await import("@/lib/demo-data");
  const messages = demoComments
    .flatMap((comment) => [comment, ...comment.replies])
    .sort((left, right) => left.created_at.localeCompare(right.created_at))
    .map((comment): ThreadMessage => {
      const parent = comment.parent_id ? demoComments.find((item) => item.id === comment.parent_id) : null;
      return {
        id: comment.id,
        thread_kind: kind,
        thread_id: threadId,
        club_id: "demo",
        user_id: comment.user_id,
        parent_id: comment.parent_id,
        body: comment.body,
        mentioned_user_ids: [],
        created_at: comment.created_at,
        edited_at: null,
        deleted_at: null,
        author: {
          id: comment.user_id,
          name: comment.profile?.name || "Membro",
          avatar_url: comment.profile?.avatar_url || null,
          avatar_crop: comment.profile?.avatar_crop || null,
        },
        parent: parent
          ? {
              id: parent.id,
              user_id: parent.user_id,
              name: parent.profile?.name || "Membro",
              preview: parent.body.slice(0, 140),
              deleted: false,
            }
          : null,
        reactions: comment.reactions.map((reaction) => ({
          emoji: reaction.emoji,
          count: reaction.users.length,
          mine: reaction.reactedByMe,
          user_ids: reaction.users.map((person) => person.id),
        })),
      };
    });
  return { ...emptyThread(), messages };
}

/**
 * One conversation (the cycle's or a meeting's) through the `thread_*` RPCs: cached messages, optimistic
 * writes and live updates.
 *
 * Live updates never replace the list: a change in the thread's tables triggers one small reload of the
 * newest page, which is merged into what is on screen (same keys, so nothing blinks). A reload that
 * started before a local write is thrown away and repeated, so it cannot undo an optimistic change.
 */
export function useThread(kind: ThreadKind, threadId: string | null) {
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { user, profile, isDemo } = useApp();
  const toast = useToast();
  const myId = user?.id || "";
  const key = threadKey(kind, threadId || "none");
  const known = useRef<{ key: string; data: ThreadState | undefined }>({ key, data: undefined });
  const localVersion = useRef(0);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const query = useStaleQuery<ThreadState>(
    key,
    async () => {
      if (isDemo) return demoThread(kind, threadId!);
      const page = await fetchThreadPage(supabase, kind, threadId!);
      return mergeLatestPage(known.current.key === key ? known.current.data : undefined, page);
    },
    Boolean(threadId),
    // Always revalidated on mount: the cache shows at once, and anything that arrived while no screen was
    // listening comes with the first reload.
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

  // ───── Live updates ─────
  const reloadTimer = useRef<number | undefined>(undefined);
  const scheduleReload = useRef<(delay: number) => void>(() => {});
  const reloadLatest = useCallback(async () => {
    if (isDemo || !threadId) return;
    const version = localVersion.current;
    try {
      const page = await fetchThreadPage(supabase, kind, threadId);
      // A local write happened meanwhile: this page may predate it, so ask again instead of applying it.
      if (version !== localVersion.current) return scheduleReload.current(150);
      setData((current) => mergeLatestPage(current, page));
    } catch {
      // Offline or a transient failure: the next event or the return to the tab reloads.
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
    const messages = kind === "cycle" ? "club_comments" : "club_messages";
    const reactions = kind === "cycle" ? "comment_reactions" : "club_message_reactions";
    const messageFilter = kind === "cycle" ? `club_id=eq.${clubId}` : `thread_id=eq.${threadId}`;
    // DELETE events carry only the key and skip the filter: reload when the key is on screen (or unknown).
    const onChange = (payload: { eventType: string; old: Record<string, unknown> }) => {
      if (payload.eventType !== "DELETE") return schedule();
      const id = payload.old.id ?? payload.old.message_id ?? payload.old.comment_id;
      const loaded = known.current.data?.messages;
      if (typeof id !== "string" || !loaded || loaded.some((message) => message.id === id)) schedule();
    };
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase
        .channel(`thread:${kind}:${threadId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: messages, filter: messageFilter }, onChange)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: reactions, filter: `club_id=eq.${clubId}` },
          onChange,
        ),
    );
    // Events missed while the tab was hidden or offline.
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

  // ───── Writes ─────
  const author = useMemo<ThreadMessage["author"]>(
    () => ({
      id: myId,
      name: profile?.name || "Você",
      avatar_url: profile?.avatar_url || null,
      avatar_crop: profile?.avatar_crop || null,
    }),
    [myId, profile],
  );

  /** Sends a message. False when it failed (the composer then gives the text back). */
  const send = useCallback(
    async (text: string, picked: readonly MentionPerson[], replyTo: ThreadMessage | null) => {
      if (!threadId) return false;
      const { body, mentionIds } = composeBody(text, picked);
      if (!body) return false;
      const pending = optimisticMessage({
        kind,
        threadId,
        clubId: clubId || "demo",
        author,
        body,
        mentionIds,
        parent: replyTo,
      });
      mutate((current) => appendMessage(current, pending));
      try {
        const saved = isDemo
          ? { ...pending, id: crypto.randomUUID() }
          : await postThreadMessage(supabase, kind, threadId, body, replyTo?.id ?? null, mentionIds);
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
    async (message: ThreadMessage, text: string, picked: readonly MentionPerson[]) => {
      const { body, mentionIds } = composeBody(text, picked);
      if (!body) return false;
      if (body === message.body) return true;
      mutate((current) =>
        patchMessage(current, message.id, (item) => ({
          ...item,
          body,
          mentioned_user_ids: mentionIds,
          edited_at: new Date().toISOString(),
        })),
      );
      try {
        if (!isDemo) {
          const saved = await editThreadMessage(supabase, kind, message.id, body, mentionIds);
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

  /** Changes the level at once and saves it; false (and the previous level back) when it failed. */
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
          message: `Notificações: ${LEVEL_LABELS[level]}`,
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

export { LEVEL_LABELS };
