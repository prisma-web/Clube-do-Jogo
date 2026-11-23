"use client";
import { useClub } from "@/components/club-provider";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import * as Popover from "@radix-ui/react-popover";
import * as Dialog from "@radix-ui/react-dialog";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import type { EmojiClickData, EmojiStyle, Theme } from "emoji-picker-react";
import {
  CornerDownRight,
  MessageCircle,
  Send,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { subscribeChannel } from "@/lib/realtime";
import { apiFetch } from "@/lib/api-client";
import type { ClubComment, CommentReaction, Game, Profile } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { Avatar } from "./ui/avatar";
import { Skeleton } from "./ui/skeleton";
import { SignalThreadConnector } from "./signal-thread-connector";

// The emoji picker (~80 KB gzip) loads only the first time someone opens it.
const EmojiPicker = dynamic(() => import("emoji-picker-react"), {
  ssr: false,
  loading: () => (
    <div className="grid h-[380px] w-[min(340px,calc(100vw-24px))] place-items-center bg-zinc-950 text-xs text-zinc-500">
      Carregando emojis…
    </div>
  ),
});

/** Same limit as the club_comments CHECK constraint (trimmed body). */
const MAX_COMMENT_LENGTH = 4000;
const OPTIMISTIC_PREFIX = "optimistic-";

type RawComment = Omit<ClubComment, "profile" | "reactions" | "replies">;
type RawReaction = {
  comment_id: string;
  emoji: string;
  user_id: string;
  game_id?: string;
  club_month?: string;
};

function fallbackProfile(userId: string): Profile {
  return { id: userId, name: "Membro", avatar_url: null };
}

function isPending(comment: ClubComment) {
  return comment.id.startsWith(OPTIMISTIC_PREFIX);
}

/** Applies `update` to the comment with `id` (root or reply). */
function mapComment(
  comments: ClubComment[],
  id: string,
  update: (comment: ClubComment) => ClubComment,
): ClubComment[] {
  return comments.map((root) =>
    root.id === id
      ? update(root)
      : root.replies.some((reply) => reply.id === id)
        ? {
            ...root,
            replies: root.replies.map((reply) =>
              reply.id === id ? update(reply) : reply,
            ),
          }
        : root,
  );
}

function byCreatedAt(left: ClubComment, right: ClubComment) {
  return left.created_at.localeCompare(right.created_at);
}

function insertComment(comments: ClubComment[], comment: ClubComment) {
  if (!comment.parent_id) {
    if (comments.some((root) => root.id === comment.id)) return comments;
    return [...comments, comment].sort(byCreatedAt);
  }
  const rootId =
    comments.find(
      (root) =>
        root.id === comment.parent_id ||
        root.replies.some((reply) => reply.id === comment.parent_id),
    )?.id || null;
  if (!rootId) return comments;
  return comments.map((root) =>
    root.id === rootId && !root.replies.some((reply) => reply.id === comment.id)
      ? { ...root, replies: [...root.replies, comment].sort(byCreatedAt) }
      : root,
  );
}

function removeComment(comments: ClubComment[], id: string) {
  return comments
    .filter((root) => root.id !== id)
    .map((root) =>
      root.replies.some((reply) => reply.id === id)
        ? { ...root, replies: root.replies.filter((reply) => reply.id !== id) }
        : root,
    );
}

/** Sets whether `person` reacted with `emoji` (idempotent, so it also works as a rollback). */
function setReaction(
  comment: ClubComment,
  emoji: string,
  person: Profile,
  reacted: boolean,
  myId: string,
): ClubComment {
  const existing = comment.reactions.find((item) => item.emoji === emoji);
  const others = (existing?.users || []).filter(
    (user) => user.id !== person.id,
  );
  const users = reacted ? [...others, person] : others;
  const next: CommentReaction = {
    emoji,
    users,
    reactedByMe: users.some((user) => user.id === myId),
  };
  const reactions = existing
    ? comment.reactions.map((item) => (item.emoji === emoji ? next : item))
    : [...comment.reactions, next];
  return {
    ...comment,
    reactions: reactions.filter((item) => item.users.length),
  };
}

export function Timeline({ game }: { game: Game }) {
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { user, profile, isDemo, selectedMonth, isHistorical, runOptimistic } =
    useApp();
  const myId = user!.id;
  const me = useMemo<Profile>(
    () => profile || { id: myId, name: "Você", avatar_url: null },
    [myId, profile],
  );
  const [body, setBody] = useState("");
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [sending, setSending] = useState(false);
  const [reactionNotice, setReactionNotice] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{
    comment: ClubComment;
    rootId: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reactionTarget, setReactionTarget] = useState<ClubComment | null>(
    null,
  );
  const [focusedCommentId, setFocusedCommentId] = useState<string | null>(null);
  const [commentsParent] = useAutoAnimate<HTMLDivElement>({
    duration: 160,
    easing: "cubic-bezier(.22, 1, .36, 1)",
  });
  const profilesById = useRef(new Map<string, Profile>());

  const query = useStaleQuery<ClubComment[]>(
    `comments:${game.id}:${selectedMonth}`,
    async () => {
      if (isDemo) {
        const { demoComments } = await import("@/lib/demo-data");
        return demoComments.map((comment) => ({
          ...comment,
          club_month: selectedMonth,
        }));
      }
      const [
        { data: comments, error: commentsError },
        { data: reactions, error: reactionsError },
      ] = await Promise.all([
        supabase
          .from("club_comments")
          .select(
            "id, user_id, game_id, club_month, parent_id, body, created_at, updated_at",
          )
          .eq("game_id", game.id)
          .eq("club_month", selectedMonth)
          .order("created_at"),
        supabase
          .from("comment_reactions")
          .select("comment_id, emoji, user_id")
          .eq("game_id", game.id)
          .eq("club_month", selectedMonth),
      ]);
      if (commentsError) throw commentsError;
      if (reactionsError) throw reactionsError;
      const userIds = Array.from(
        new Set([
          ...(comments || []).map((comment) => comment.user_id),
          ...(reactions || []).map((reaction) => reaction.user_id),
        ]),
      );
      const { data: profiles, error: profilesError } = userIds.length
        ? await supabase
            .from("profiles")
            .select("id, name, avatar_url, avatar_crop")
            .in("id", userIds)
        : { data: [], error: null };
      if (profilesError) throw profilesError;
      (profiles || []).forEach((item) =>
        profilesById.current.set(item.id, item as Profile),
      );
      const profileOf = (id: string) =>
        profilesById.current.get(id) || fallbackProfile(id);
      const reactionMap = new Map<string, Map<string, Profile[]>>();
      ((reactions || []) as unknown as RawReaction[]).forEach((reaction) => {
        if (!reactionMap.has(reaction.comment_id))
          reactionMap.set(reaction.comment_id, new Map());
        const byEmoji = reactionMap.get(reaction.comment_id)!;
        const people = byEmoji.get(reaction.emoji) || [];
        people.push(profileOf(reaction.user_id));
        byEmoji.set(reaction.emoji, people);
      });
      const mapped = ((comments || []) as unknown as RawComment[]).map(
        (comment): ClubComment => ({
          ...comment,
          profile: profileOf(comment.user_id),
          reactions: Array.from(
            reactionMap.get(comment.id)?.entries() || [],
          ).map(([emoji, users]): CommentReaction => ({
            emoji,
            users,
            reactedByMe: users.some((person) => person.id === myId),
          })),
          replies: [],
        }),
      );
      const roots = mapped.filter((comment) => !comment.parent_id);
      mapped
        .filter((comment) => comment.parent_id)
        .forEach((reply) => {
          const direct = mapped.find(
            (comment) => comment.id === reply.parent_id,
          );
          const root = direct?.parent_id
            ? roots.find((comment) => comment.id === direct.parent_id)
            : roots.find((comment) => comment.id === reply.parent_id);
          root?.replies.push(reply);
        });
      return roots;
    },
  );
  const comments = query.data || [];
  const refreshTimeline = query.refresh;
  const setComments = query.setData;

  // Live updates: other members' new comments and reactions are applied in place; edits and
  // deletions (whose payload carries only the key) trigger one debounced reload. Events for
  // other games or cycles of the club, and this member's own inserts (already shown
  // optimistically), are ignored.
  useEffect(() => {
    if (isDemo) return;
    let timer: number | undefined;
    const scheduleRefresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void refreshTimeline(), 400);
    };
    const inScope = (row: Partial<RawReaction & RawComment>) =>
      (!row.game_id || row.game_id === game.id) &&
      (!row.club_month || row.club_month === selectedMonth);
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase
        .channel(`timeline:${clubId}:${game.id}:${selectedMonth}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "club_comments",
            filter: `club_id=eq.${clubId}`,
          },
          (payload) => {
            const row = (
              payload.eventType === "DELETE" ? payload.old : payload.new
            ) as Partial<RawComment>;
            if (!inScope(row)) return;
            if (payload.eventType === "INSERT") {
              if (row.user_id === myId) return;
              const author = row.user_id
                ? profilesById.current.get(row.user_id)
                : undefined;
              if (!author || !row.id) return scheduleRefresh();
              setComments((current) =>
                insertComment(current || [], {
                  ...(row as RawComment),
                  profile: author,
                  reactions: [],
                  replies: [],
                }),
              );
              return;
            }
            scheduleRefresh();
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "comment_reactions",
            filter: `club_id=eq.${clubId}`,
          },
          (payload) => {
            const row = (
              payload.eventType === "DELETE" ? payload.old : payload.new
            ) as Partial<RawReaction>;
            if (!inScope(row)) return;
            if (payload.eventType === "INSERT") {
              if (row.user_id === myId) return;
              const person = row.user_id
                ? profilesById.current.get(row.user_id)
                : undefined;
              if (!person || !row.comment_id || !row.emoji)
                return scheduleRefresh();
              setComments((current) =>
                mapComment(current || [], row.comment_id!, (comment) =>
                  setReaction(comment, row.emoji!, person, true, myId),
                ),
              );
              return;
            }
            scheduleRefresh();
          },
        ),
    );

    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [
    clubId,
    game.id,
    isDemo,
    myId,
    refreshTimeline,
    selectedMonth,
    setComments,
    supabase,
  ]);

  async function post(parentId: string | null) {
    const text = (parentId ? replyBody : body).trim();
    if (!text || isHistorical || text.length > MAX_COMMENT_LENGTH) return;
    setSending(true);
    const now = new Date().toISOString();
    const tempId = `${OPTIMISTIC_PREFIX}${crypto.randomUUID()}`;
    const next: ClubComment = {
      id: tempId,
      user_id: myId,
      game_id: game.id,
      club_month: selectedMonth,
      parent_id: parentId,
      body: text,
      created_at: now,
      updated_at: now,
      profile: me,
      reactions: [],
      replies: [],
    };
    setBody("");
    setReplyBody("");
    setReplyingTo(null);
    if (isDemo) {
      setComments((current) => insertComment(current || [], next));
    } else {
      let saved: { id: string; created_at: string } | null = null;
      const ok = await runOptimistic(
        parentId ? "Enviando resposta…" : "Publicando comentário…",
        () => setComments((current) => insertComment(current || [], next)),
        () => setComments((current) => removeComment(current || [], tempId)),
        async () => {
          const result = await supabase
            .from("club_comments")
            .insert({
              user_id: myId,
              game_id: game.id,
              club_month: selectedMonth,
              parent_id: parentId,
              body: text,
            })
            .select("id, created_at")
            .single();
          saved = result.data;
          return result;
        },
      );
      const stored = saved as { id: string; created_at: string } | null;
      if (ok && stored) {
        // Swap the temporary id for the real one; no full reload needed.
        setComments((current) =>
          mapComment(current || [], tempId, (comment) => ({
            ...comment,
            id: stored.id,
            created_at: stored.created_at,
          })),
        );
        void apiFetch("/api/push/comment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ commentId: stored.id }),
        }).catch(() => {});
      } else if (!ok) {
        if (parentId) {
          setReplyingTo(parentId);
          setReplyBody(text);
        } else setBody(text);
      }
    }
    setSending(false);
  }

  const toggleReaction = useCallback(
    async (comment: ClubComment, emoji: string) => {
      if (isPending(comment)) return;
      const reaction = comment.reactions.find((item) => item.emoji === emoji);
      if (!reaction && comment.reactions.length >= 10) {
        setReactionNotice(
          "Limite de 10 emojis diferentes atingido neste comentário.",
        );
        return;
      }
      setReactionNotice("");
      const wasReacted = Boolean(reaction?.reactedByMe);
      const update = (reacted: boolean) => () =>
        setComments((current) =>
          mapComment(current || [], comment.id, (item) =>
            setReaction(item, emoji, me, reacted, myId),
          ),
        );
      if (isDemo) {
        update(!wasReacted)();
        return;
      }
      await runOptimistic(
        wasReacted ? "Removendo reação…" : "Adicionando reação…",
        update(!wasReacted),
        update(wasReacted),
        () =>
          wasReacted
            ? supabase
                .from("comment_reactions")
                .delete()
                .eq("comment_id", comment.id)
                .eq("user_id", myId)
                .eq("emoji", emoji)
            : supabase.from("comment_reactions").insert({
                comment_id: comment.id,
                user_id: myId,
                emoji,
                game_id: game.id,
                club_month: selectedMonth,
              }),
      );
    },
    [
      game.id,
      isDemo,
      me,
      myId,
      runOptimistic,
      selectedMonth,
      setComments,
      supabase,
    ],
  );

  async function deleteComment() {
    if (!deleteTarget || isHistorical) return;
    const { comment } = deleteTarget;
    setDeleting(true);
    const remove = () =>
      setComments((current) => removeComment(current || [], comment.id));
    if (isDemo) {
      remove();
      setDeleteTarget(null);
    } else {
      const deleted = await runOptimistic(
        "Apagando comentário…",
        remove,
        () => setComments((current) => insertComment(current || [], comment)),
        () =>
          supabase
            .from("club_comments")
            .delete()
            .eq("id", comment.id)
            .eq("user_id", myId),
      );
      if (deleted) setDeleteTarget(null);
    }
    setDeleting(false);
  }

  const onReply = useCallback(
    (commentId: string) =>
      setReplyingTo((current) => (current === commentId ? null : commentId)),
    [],
  );
  const onDelete = useCallback(
    (comment: ClubComment, rootId: string) =>
      setDeleteTarget({ comment, rootId }),
    [],
  );

  return (
    <>
      <div ref={commentsParent} className="space-y-4">
        {!isHistorical && (
          <div className="comment-composer rounded-2xl bg-white/[0.025] p-3">
            <div className="flex items-start gap-3">
              <Avatar
                src={profile?.avatar_url}
                crop={profile?.avatar_crop}
                name={profile?.name}
                className="comment-avatar size-9"
              />
              <textarea
                value={body}
                maxLength={MAX_COMMENT_LENGTH}
                onChange={(event) => setBody(event.target.value)}
                rows={2}
                placeholder="O que você está achando do jogo?"
                className="min-h-16 min-w-0 flex-1 resize-none bg-transparent py-1 text-sm leading-relaxed outline-none placeholder:text-zinc-600"
              />
            </div>
            <div className="mt-2 flex items-center justify-end gap-3">
              {body.length > MAX_COMMENT_LENGTH - 500 && (
                <span
                  className="text-[10px] font-semibold tabular-nums text-zinc-500"
                  aria-live="polite"
                >
                  {body.length.toLocaleString("pt-BR")} de{" "}
                  {MAX_COMMENT_LENGTH.toLocaleString("pt-BR")}
                </span>
              )}
              <button
                disabled={!body.trim() || sending}
                onClick={() => void post(null)}
                className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-xl bg-violet-600 px-4 text-xs font-bold transition active:scale-95 disabled:bg-zinc-800 disabled:text-zinc-600"
              >
                <Send className="size-3.5" />
                Comentar
              </button>
            </div>
          </div>
        )}
        {reactionNotice && (
          <div className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {reactionNotice}
          </div>
        )}
        {query.isInitialLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-32 w-full" />
            ))}
          </div>
        ) : query.error && comments.length === 0 ? (
          <div
            role="alert"
            className="grid min-h-40 place-items-center rounded-3xl border border-dashed border-white/10 p-8 text-center"
          >
            <div>
              <h3 className="text-sm font-bold text-zinc-300">
                Não foi possível carregar a conversa
              </h3>
              <button
                type="button"
                onClick={() => void refreshTimeline()}
                className="mt-3 h-9 rounded-xl border border-white/10 px-4 text-xs font-bold"
              >
                Tentar novamente
              </button>
            </div>
          </div>
        ) : comments.length === 0 ? (
          <div className="grid min-h-56 place-items-center rounded-3xl border border-dashed border-white/10 p-8 text-center">
            <div>
              <MessageCircle className="mx-auto size-8 text-zinc-700" />
              <h3 className="mt-3 text-sm font-bold text-zinc-300">
                A conversa ainda não começou
              </h3>
              <p className="mt-1 text-xs text-zinc-500">
                Compartilhe a primeira impressão sobre o jogo.
              </p>
            </div>
          </div>
        ) : (
          comments.map((comment) => {
            const focusedReply = comment.replies.find(
              (reply) => reply.id === focusedCommentId,
            );
            const pathActive =
              focusedCommentId === comment.id || Boolean(focusedReply);
            return (
              <div
                key={comment.id}
                className="thread-group"
                data-thread-path-active={pathActive || undefined}
              >
                <Comment
                  comment={comment}
                  rootId={comment.id}
                  pathActive={pathActive}
                  selected={focusedCommentId === comment.id}
                  myId={myId}
                  isHistorical={isHistorical}
                  onFocus={setFocusedCommentId}
                  onToggleReaction={toggleReaction}
                  onShowReactions={setReactionTarget}
                  onReply={onReply}
                  onDelete={onDelete}
                />
                {(comment.replies.length > 0 || replyingTo === comment.id) && (
                  <div className="thread-branch ml-9 mt-3 space-y-2 pl-4 sm:ml-12">
                    {comment.replies.map((reply) => (
                      <div
                        key={reply.id}
                        className="thread-path"
                        data-thread-path-active={
                          focusedCommentId === reply.id || undefined
                        }
                      >
                        <SignalThreadConnector
                          active={focusedCommentId === reply.id}
                          className="signal-thread-connector"
                        />
                        <Comment
                          comment={reply}
                          rootId={comment.id}
                          nested
                          pathActive={focusedCommentId === reply.id}
                          selected={focusedCommentId === reply.id}
                          myId={myId}
                          isHistorical={isHistorical}
                          onFocus={setFocusedCommentId}
                          onToggleReaction={toggleReaction}
                          onShowReactions={setReactionTarget}
                          onReply={onReply}
                          onDelete={onDelete}
                        />
                      </div>
                    ))}
                    {replyingTo === comment.id && (
                      <div className="mt-2 flex items-center gap-2">
                        <input
                          autoFocus
                          value={replyBody}
                          maxLength={MAX_COMMENT_LENGTH}
                          onChange={(event) => setReplyBody(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && !sending)
                              void post(comment.id);
                          }}
                          placeholder={`Responder a ${comment.profile?.name || "membro"}…`}
                          className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 text-xs outline-none focus:border-violet-500"
                        />
                        <button
                          aria-label="Enviar resposta"
                          disabled={!replyBody.trim() || sending}
                          onClick={() => void post(comment.id)}
                          className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-600 disabled:bg-zinc-800"
                        >
                          <Send className="size-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      <Dialog.Root
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm" />
          <Dialog.Content className="animated-modal fixed left-1/2 top-1/2 z-[91] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/10 bg-[#121216] p-5 shadow-2xl outline-none">
            <Dialog.Title className="text-base font-black">
              Apagar comentário?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-relaxed text-zinc-400">
              {deleteTarget &&
              !deleteTarget.comment.parent_id &&
              deleteTarget.comment.replies.length > 0
                ? "As respostas também serão apagadas."
                : "Esta ação não pode ser desfeita."}
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <Dialog.Close asChild>
                <button
                  disabled={deleting}
                  className="h-10 rounded-xl bg-white/5 px-4 text-xs font-bold text-zinc-300 transition hover:bg-white/10 disabled:opacity-50"
                >
                  Cancelar
                </button>
              </Dialog.Close>
              <button
                disabled={deleting}
                onClick={() => void deleteComment()}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-red-600 px-4 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                <Trash2 className="size-3.5" />
                {deleting ? "Apagando…" : "Apagar"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root
        open={Boolean(reactionTarget)}
        onOpenChange={(open) => {
          if (!open) setReactionTarget(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm" />
          <Dialog.Content className="app-dialog animated-modal fixed left-1/2 top-1/2 z-[91] max-h-[80dvh] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-white/10 bg-[#121216] shadow-2xl outline-none">
            <div className="app-dialog-header border-b border-white/8 px-5 py-4">
              <Dialog.Title className="text-base font-black">
                Reações
              </Dialog.Title>
              <Dialog.Description className="sr-only">
                Pessoas que reagiram a este comentário.
              </Dialog.Description>
            </div>
            <div className="max-h-[64dvh] overflow-y-auto p-3">
              {reactionTarget?.reactions.flatMap((reaction) =>
                reaction.users.map((person) => (
                  <div
                    key={`${reaction.emoji}-${person.id}`}
                    className="reaction-person flex items-center gap-3 rounded-xl px-2 py-2.5"
                  >
                    <Avatar
                      src={person.avatar_url}
                      crop={person.avatar_crop}
                      name={person.name}
                      className="size-10"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold">
                      {person.name || "Membro"}
                    </span>
                    <span
                      className="text-xl"
                      aria-label={`Reagiu com ${reaction.emoji}`}
                    >
                      {reaction.emoji}
                    </span>
                  </div>
                )),
              )}
            </div>
            <div className="border-t border-white/8 p-3">
              <Dialog.Close className="h-10 w-full rounded-xl bg-white/5 text-xs font-bold">
                Fechar
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

// Module-level components: declaring them inside Timeline's render would give React a new
// component type on every render, remounting every comment (and closing any open picker).
const ReactionPicker = memo(function ReactionPicker({
  comment,
  onToggleReaction,
}: {
  comment: ClubComment;
  onToggleReaction: (comment: ClubComment, emoji: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label="Adicionar reação"
        onClick={(event) => event.stopPropagation()}
        className="grid size-7 place-items-center rounded-full text-zinc-600 transition hover:bg-white/5 hover:text-zinc-300"
      >
        <SmilePlus className="size-3.5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={8}
          className="animated-popup z-[90] overflow-hidden rounded-2xl border border-white/10 shadow-2xl"
        >
          <EmojiPicker
            theme={"dark" as Theme}
            emojiStyle={"native" as EmojiStyle}
            width={Math.min(
              340,
              typeof window === "undefined" ? 320 : window.innerWidth - 24,
            )}
            height={380}
            previewConfig={{ showPreview: false }}
            searchPlaceHolder="Buscar emoji"
            onEmojiClick={(data: EmojiClickData) =>
              onToggleReaction(comment, data.emoji)
            }
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
});

const Comment = memo(function Comment({
  comment,
  rootId,
  nested = false,
  pathActive = false,
  selected,
  myId,
  isHistorical,
  onFocus,
  onToggleReaction,
  onShowReactions,
  onReply,
  onDelete,
}: {
  comment: ClubComment;
  rootId: string;
  nested?: boolean;
  pathActive?: boolean;
  selected: boolean;
  myId: string;
  isHistorical: boolean;
  onFocus: (commentId: string) => void;
  onToggleReaction: (comment: ClubComment, emoji: string) => void;
  onShowReactions: (comment: ClubComment) => void;
  onReply: (commentId: string) => void;
  onDelete: (comment: ClubComment, rootId: string) => void;
}) {
  const reactionHold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressReactionClick = useRef(false);
  const pending = isPending(comment);
  const clearHold = () => {
    if (reactionHold.current) clearTimeout(reactionHold.current);
  };
  return (
    <article
      className={
        nested
          ? "thread-transmission thread-reply flex gap-2.5 rounded-2xl bg-white/[0.025] px-3 py-3"
          : "thread-transmission comment-card rounded-2xl bg-white/[0.025] p-4"
      }
      data-thread-active={pathActive || undefined}
      data-thread-selected={selected || undefined}
      aria-busy={pending || undefined}
      tabIndex={0}
      aria-label={`Focar transmissão de ${comment.profile?.name || "membro"}`}
      onClick={() => onFocus(comment.id)}
      onFocus={() => onFocus(comment.id)}
      onKeyDown={(event) => {
        if (
          event.currentTarget !== event.target ||
          (event.key !== "Enter" && event.key !== " ")
        )
          return;
        event.preventDefault();
        onFocus(comment.id);
      }}
    >
      <Avatar
        src={comment.profile?.avatar_url}
        crop={comment.profile?.avatar_crop}
        name={comment.profile?.name}
        className={`comment-avatar ${nested ? "size-8" : "size-9"}`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="truncate text-xs font-extrabold text-zinc-200">
            {comment.profile?.name || "Membro"}
          </span>
          <time className="shrink-0 rounded-full border border-white/[0.06] bg-white/[0.045] px-2 py-1 text-[10px] font-semibold text-zinc-400">
            {pending ? "Enviando…" : formatDateTime(comment.created_at)}
          </time>
        </div>
        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-300">
          {comment.body}
        </p>
        {!pending && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {comment.reactions.map((reaction) => (
              <button
                key={reaction.emoji}
                data-active={reaction.reactedByMe}
                onPointerDown={() => {
                  reactionHold.current = setTimeout(() => {
                    suppressReactionClick.current = true;
                    onShowReactions(comment);
                  }, 520);
                }}
                onPointerUp={clearHold}
                onPointerCancel={clearHold}
                onPointerLeave={clearHold}
                onClick={(event) => {
                  if (suppressReactionClick.current) {
                    event.preventDefault();
                    suppressReactionClick.current = false;
                    return;
                  }
                  if (!isHistorical)
                    void onToggleReaction(comment, reaction.emoji);
                }}
                title={reaction.users.map((person) => person.name).join(", ")}
                className={`comment-reaction inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full border px-2 text-xs transition active:scale-95 ${reaction.reactedByMe ? "border-violet-400/35 bg-violet-500/15 text-violet-200" : "border-white/8 bg-white/[0.035] text-zinc-400"}`}
              >
                <span>{reaction.emoji}</span>
                <span className="text-[10px] font-bold">
                  {reaction.users.length}
                </span>
              </button>
            ))}
            {!isHistorical && (
              <ReactionPicker
                comment={comment}
                onToggleReaction={onToggleReaction}
              />
            )}
            {!nested && !isHistorical && (
              <button
                onClick={() => onReply(comment.id)}
                className="ml-1 inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[10px] font-bold text-zinc-500 hover:bg-white/5 hover:text-zinc-300"
              >
                <CornerDownRight className="size-3" />
                Responder
              </button>
            )}
            {!isHistorical && comment.user_id === myId && (
              <button
                type="button"
                onClick={() => onDelete(comment, rootId)}
                aria-label="Apagar comentário"
                title="Apagar comentário"
                className="ml-auto grid size-7 place-items-center rounded-full text-zinc-600 transition hover:bg-red-500/10 hover:text-red-300"
              >
                <Trash2 className="size-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
});
