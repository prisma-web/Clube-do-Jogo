"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { EmojiClickData, EmojiStyle, Theme } from "emoji-picker-react";
import { ArrowDown, Bell, BellOff, Check, CloudOff, Ellipsis, Lock, MessageCircle } from "lucide-react";
import { groupThreadMessages, THREAD_NOTIFICATION_LEVELS } from "@clube-do-jogo/domain/notifications";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { Button, IconButton } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { Sheet } from "@/components/ui/sheet";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useBottomAnchor, useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { CLUB_MEMBERS_KEY, fetchClubMembers, type ClubMember } from "@/lib/club-members";
import { previewText, type ThreadKind, type ThreadMessage } from "@/lib/conversation";
import { copyText } from "@/lib/invites";
import { createClient } from "@/lib/supabase/client";
import { dayKey, formatDayHeading } from "@/lib/when";
import { cn } from "@/lib/utils";
import { Composer, ComposerDock } from "./composer";
import { MessageBubble, type BubbleActions } from "./message-bubble";
import { LEVEL_LABELS, useThread } from "./use-thread";

// The emoji picker (~80 KB gzip) loads only when someone asks for more reactions.
const EmojiPicker = dynamic(() => import("emoji-picker-react"), {
  ssr: false,
  loading: () => <Skeleton className="h-[380px] w-full rounded-card" />,
});

type Candidate = Pick<ClubMember, "id" | "name" | "avatar_url" | "avatar_crop">;

/** How close to the end of the page still counts as "reading the latest messages". */
const NEAR_END = 140;

function distanceToEnd() {
  return document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
}

function scrollToEnd() {
  window.scrollTo({ top: document.documentElement.scrollHeight });
}

/** A value that changes once a minute, so relative times ("há 5 min") stay current. */
function useMinuteTick() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Groups of consecutive messages of one person, each marked when it starts a new calendar day. */
function groupByAuthorAndDay(messages: readonly ThreadMessage[]) {
  const groups: Array<{ items: ThreadMessage[]; newDay: boolean }> = [];
  let lastDay = "";
  for (const items of groupThreadMessages(messages)) {
    const day = dayKey(items[0].created_at);
    groups.push({ items, newDay: day !== lastDay });
    lastDay = day;
  }
  return groups;
}

/** Same geometry as real bubbles, so the conversation arrives without a jump. */
function ConversationSkeleton() {
  return (
    <div className="space-y-4" aria-label="Carregando a conversa">
      {[
        ["w-2/3", false],
        ["w-1/2", false],
        ["w-3/5", true],
        ["w-2/5", false],
      ].map(([width, mine], index) => (
        <div key={index} className={cn("flex items-end gap-2", mine && "flex-row-reverse")}>
          {!mine && <Skeleton className="size-8 rounded-full" />}
          <Skeleton className={cn("h-11 rounded-card", width as string)} />
        </div>
      ))}
    </div>
  );
}

/** The "…" of a conversation: how much of it notifies this person. */
export function ThreadMenu({
  level,
  custom,
  clubDefault,
  onChange,
}: {
  level: keyof typeof LEVEL_LABELS;
  custom: boolean;
  clubDefault: keyof typeof LEVEL_LABELS;
  onChange: (level: keyof typeof LEVEL_LABELS) => void;
}) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <IconButton label="Opções da conversa" variant="plain">
          <Ellipsis />
        </IconButton>
      </MenuTrigger>
      <MenuContent className="min-w-64">
        <MenuLabel>Notificações desta conversa</MenuLabel>
        {THREAD_NOTIFICATION_LEVELS.map((option) => (
          <MenuItem
            key={option.level}
            role="menuitemradio"
            aria-checked={option.level === level}
            icon={option.level === level ? <Check className="text-accent-text" /> : undefined}
            onSelect={() => onChange(option.level)}
          >
            {option.label}
          </MenuItem>
        ))}
        <p className="px-3 pb-2 pt-1 text-caption text-label-2">
          {custom ? `Padrão do clube: ${LEVEL_LABELS[clubDefault]}.` : "Você está usando o padrão do clube."}
        </p>
      </MenuContent>
    </Menu>
  );
}

/**
 * A conversation in the WhatsApp/Instagram style, shared by the cycle and by each meeting: bubbles grouped
 * by author, quoted replies, reactions, edit and delete, `@` mentions and a field pinned to the bottom.
 * The page scrolls (no inner scroll area): new messages are added at the end, so reading above never
 * jumps; "Novas mensagens ↓" appears instead.
 */
export function Conversation({
  kind,
  threadId,
  readOnly = false,
  readOnlyNote = "Esta conversa está encerrada e fica só para leitura.",
  startAtEnd = false,
  header,
  members: membersProp,
  emptyMessage = "Seja a primeira pessoa a comentar.",
  placeholder,
  autoFocus = false,
}: {
  kind: ThreadKind;
  threadId: string | null;
  readOnly?: boolean;
  readOnlyNote?: string;
  /** Opens at the newest message (the full-screen conversation). Sections inside a page start at their top. */
  startAtEnd?: boolean;
  /** Renders the heading of the conversation around its "…" menu. Default: a "Conversa" row. */
  header?: (menu: React.ReactNode) => React.ReactNode;
  /** People who can be mentioned, when the screen already has them (a meeting's members). */
  members?: readonly Candidate[];
  emptyMessage?: string;
  placeholder?: string;
  /** The field takes the focus on arrival (the club page's "Escrever…" leads here to type). */
  autoFocus?: boolean;
}) {
  const { clubId } = useClub();
  const { isAdmin, isDemo } = useApp();
  const toast = useToast();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const thread = useThread(kind, threadId);
  const { state, myId } = thread;
  const now = useMinuteTick();
  const membersQuery = useStaleQuery<ClubMember[]>(
    CLUB_MEMBERS_KEY,
    () => fetchClubMembers(supabase, clubId!),
    Boolean(clubId) && !membersProp && !readOnly && !isDemo,
    { staleTime: 5 * 60_000 },
  );
  const members = membersProp || membersQuery.data || [];

  // Kept in state (not a ref): the pinned field is placed from it as soon as it is in the page.
  const [section, setSection] = useState<HTMLElement | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<ThreadMessage | null>(null);
  const [editing, setEditing] = useState<ThreadMessage | null>(null);
  const [focusSignal, setFocusSignal] = useState(autoFocus ? 1 : 0);
  const [deleteTarget, setDeleteTarget] = useState<ThreadMessage | null>(null);
  const [reactionTarget, setReactionTarget] = useState<ThreadMessage | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [dockHeight, setDockHeight] = useState(0);

  // ───── Scroll: stay at the end only for someone who is at the end ─────
  /** The person is following the end of the conversation (opened there, scrolled there, or just sent). */
  const pinned = useRef(startAtEnd);
  useEffect(() => {
    const onScroll = () => {
      pinned.current = distanceToEnd() < NEAR_END;
      if (pinned.current) setUnseen((count) => (count ? 0 : count));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const tracker = useRef<{ ids: Set<string>; firstId: string | null } | null>(null);
  /** Position of the first loaded message before an older page is added, to keep it where it was. */
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const messages = state?.messages;
  useLayoutEffect(() => {
    if (!messages) return;
    const previous = tracker.current;
    tracker.current = { ids: new Set(messages.map((message) => message.id)), firstId: messages[0]?.id ?? null };
    if (!previous) {
      if (startAtEnd) {
        scrollToEnd();
        // The router scrolls to the top of a new page after this effect; go back to the end before painting.
        requestAnimationFrame(() => {
          if (pinned.current) scrollToEnd();
        });
      }
      return;
    }
    if (anchor.current && previous.firstId !== (messages[0]?.id ?? null)) {
      const element = document.getElementById(`message-${anchor.current.id}`);
      if (element) window.scrollBy({ top: element.getBoundingClientRect().top - anchor.current.top });
      anchor.current = null;
    }
    let start = messages.length;
    while (start > 0 && !previous.ids.has(messages[start - 1].id)) start -= 1;
    const added = messages.slice(start);
    if (!added.length) return;
    if (added.some((message) => message.user_id === myId) || distanceToEnd() < NEAR_END) {
      pinned.current = true;
      scrollToEnd();
    } else {
      setUnseen((count) => count + added.length);
    }
  }, [messages, myId, startAtEnd]);

  // The field grew (more lines, a reply chip) or the keyboard covers more of the page (iOS): someone at the end
  // stays at the end.
  const keyboard = useKeyboardInset();
  useLayoutEffect(() => {
    if (pinned.current && tracker.current) scrollToEnd();
  }, [dockHeight, keyboard]);
  // The keyboard opened or closed (Android: the page itself got shorter or taller), or the phone turned.
  useBottomAnchor(() => pinned.current && Boolean(tracker.current), scrollToEnd);

  const jumpTo = useCallback(
    (id: string) => {
      const element = document.getElementById(`message-${id}`);
      if (!element) {
        toast.show({ message: "A mensagem original está mais acima. Carregue as anteriores para vê-la." });
        return;
      }
      element.scrollIntoView({ block: "center", behavior: "smooth" });
      setHighlighted(id);
      window.setTimeout(() => setHighlighted((current) => (current === id ? null : current)), 1600);
    },
    [toast],
  );

  const loadOlder = () => {
    const first = messages?.[0];
    const element = first ? document.getElementById(`message-${first.id}`) : null;
    anchor.current = first && element ? { id: first.id, top: element.getBoundingClientRect().top } : null;
    void thread.loadOlder();
  };

  const { react } = thread;
  const actions = useMemo<BubbleActions>(
    () => ({
      onMenuChange: setMenuFor,
      onReply: (message) => {
        setEditing(null);
        setReplyTo(message);
        setFocusSignal((value) => value + 1);
      },
      onEdit: (message) => {
        setReplyTo(null);
        setEditing(message);
        setFocusSignal((value) => value + 1);
      },
      onDelete: setDeleteTarget,
      onReact: (message, emoji) => void react(message, emoji),
      onMoreReactions: setReactionTarget,
      onCopy: (message) =>
        void copyText(previewText(message.body, 4000)).then((copied) =>
          toast.show(copied ? { message: "Texto copiado" } : { message: "Não foi possível copiar.", tone: "error" }),
        ),
      onJump: jumpTo,
    }),
    [jumpTo, react, toast],
  );

  const groups = useMemo(() => groupByAuthorAndDay(messages || []), [messages]);
  const menu = state ? (
    <ThreadMenu
      level={state.level}
      custom={state.levelCustom}
      clubDefault={state.clubDefault}
      onChange={(level) => void thread.setLevel(level)}
    />
  ) : (
    <span className="size-11 shrink-0" aria-hidden />
  );
  const canWrite = !readOnly && Boolean(threadId);
  const muted = state?.level === "muted";

  return (
    <section ref={setSection} aria-label="Conversa" className="min-w-0">
      {header ? (
        header(menu)
      ) : (
        <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
          <h2 className="font-display flex min-w-0 items-center gap-2 text-title3 text-label">
            Conversa
            {state && (
              <span className="text-label-3" title={`Notificações: ${LEVEL_LABELS[state.level]}`}>
                {muted ? <BellOff aria-hidden className="size-4" /> : <Bell aria-hidden className="size-4" />}
                <span className="sr-only">Notificações: {LEVEL_LABELS[state.level]}</span>
              </span>
            )}
          </h2>
          {menu}
        </div>
      )}

      <div className="min-h-[45svh]">
        {!state ? (
          thread.status === "error" ? (
            <EmptyState
              compact
              icon={<CloudOff />}
              title="Não foi possível carregar a conversa"
              message={thread.error?.message}
              action={
                <Button variant="tinted" size="sm" onClick={() => void thread.refresh()}>
                  Tentar de novo
                </Button>
              }
            />
          ) : (
            <DelayedSkeleton loading fallback={<ConversationSkeleton />} />
          )
        ) : state.messages.length === 0 ? (
          <EmptyState
            compact
            icon={<MessageCircle />}
            title="Nenhuma mensagem ainda"
            message={readOnly ? undefined : emptyMessage}
          />
        ) : (
          <>
            {state.nextBefore && (
              <div className="mb-3 flex justify-center">
                <Button variant="gray" size="sm" loading={thread.loadingOlder} onClick={loadOlder}>
                  Ver mensagens anteriores
                </Button>
              </div>
            )}
            {/* A log: screen readers announce messages as they arrive, not the whole history. */}
            <div role="log" aria-label="Mensagens" aria-relevant="additions">
              <ol>
                {groups.map(({ items, newDay }) => (
                  <Fragment key={items[0].id}>
                    {newDay && (
                      <li className="my-3 flex justify-center first:mt-0">
                        <span className="rounded-button bg-fill-3 px-3 py-1 text-caption font-medium text-label-2">
                          {formatDayHeading(items[0].created_at, new Date(now))}
                        </span>
                      </li>
                    )}
                    {items.map((message, index) => (
                      <MessageBubble
                        key={message.id}
                        message={message}
                        myId={myId}
                        first={index === 0}
                        last={index === items.length - 1}
                        canWrite={canWrite}
                        canDelete={message.user_id === myId || isAdmin}
                        menuOpen={menuFor === message.id}
                        highlighted={highlighted === message.id}
                        now={now}
                        actions={actions}
                      />
                    ))}
                  </Fragment>
                ))}
              </ol>
            </div>
          </>
        )}
      </div>

      {canWrite ? (
        <>
          {/* Reserves the space the pinned field covers at the end of the list. While typing the tab bar is
              gone and the field drops onto the keyboard: the page's room for the tab bar goes too, so the
              latest message stays right above the field. */}
          <div
            aria-hidden
            style={{ height: (dockHeight ? dockHeight + 12 : 76) + keyboard }}
            className="max-[900px]:[html[data-typing]_&]:-mb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+1.25rem)]"
          />
          <ComposerDock anchor={section} onHeight={setDockHeight}>
            {unseen > 0 && (
              <div className="pointer-events-none absolute inset-x-0 bottom-full mb-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    pinned.current = true;
                    setUnseen(0);
                    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
                  }}
                  className="glass-strong pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-button px-4 text-subhead font-semibold text-accent-text"
                >
                  {unseen === 1 ? "Nova mensagem" : `${unseen} novas mensagens`}
                  <ArrowDown aria-hidden className="size-4" strokeWidth={2.4} />
                </button>
              </div>
            )}
            <Composer
              draftKey={`${kind}:${threadId}`}
              members={members}
              myId={myId}
              replyTo={replyTo}
              editing={editing}
              onCancelReply={() => setReplyTo(null)}
              onCancelEdit={() => setEditing(null)}
              onSend={(text, picked) => {
                const parent = replyTo;
                setReplyTo(null);
                return thread.send(text, picked, parent);
              }}
              onEdit={thread.edit}
              placeholder={placeholder}
              focusSignal={focusSignal}
            />
          </ComposerDock>
        </>
      ) : (
        state && (
          <p className="mt-4 flex items-center justify-center gap-2 text-footnote text-label-2">
            <Lock aria-hidden className="size-4 shrink-0" />
            {readOnlyNote}
          </p>
        )
      )}

      <Confirm
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Apagar esta mensagem?"
        message={
          kind === "cycle"
            ? "Ela some para todo o clube, junto com as respostas a ela. Não dá para desfazer."
            : "Ela some para todo o clube. Não dá para desfazer."
        }
        confirmLabel="Apagar"
        destructive
        onConfirm={() => {
          const target = deleteTarget;
          if (!target) return;
          if (replyTo?.id === target.id) setReplyTo(null);
          if (editing?.id === target.id) setEditing(null);
          void thread.remove(target);
        }}
      />

      <Sheet
        open={Boolean(reactionTarget)}
        onOpenChange={(open) => !open && setReactionTarget(null)}
        title="Reagir"
        description={reactionTarget ? previewText(reactionTarget.body, 80) : undefined}
      >
        {reactionTarget && (
          <EmojiPicker
            theme={(getComputedStyle(document.documentElement).colorScheme === "light" ? "light" : "dark") as Theme}
            emojiStyle={"native" as EmojiStyle}
            width="100%"
            height={380}
            previewConfig={{ showPreview: false }}
            searchPlaceHolder="Buscar emoji"
            onEmojiClick={(data: EmojiClickData) => {
              const target = reactionTarget;
              setReactionTarget(null);
              const already = target.reactions.some((reaction) => reaction.emoji === data.emoji && reaction.mine);
              if (!already) void thread.react(target, data.emoji);
            }}
          />
        )}
      </Sheet>
    </section>
  );
}
