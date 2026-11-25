import type { DataSupabaseClient } from "@clube-do-jogo/data";
import {
  extractMentionIds,
  mentionMarkup,
  mentionName,
  mentionsToPlainText,
  parseMentions,
} from "@clube-do-jogo/domain/mentions";
import type {
  ThreadKind,
  ThreadMessage,
  ThreadMessagesPage,
  ThreadNotificationLevel,
} from "@clube-do-jogo/domain/notifications";
import { callRpc } from "./club-rpc";

export type { ThreadKind, ThreadMessage, ThreadMessagesPage, ThreadNotificationLevel };

export const THREAD_PAGE_SIZE = 50;
const OPTIMISTIC_PREFIX = "optimistic-";

/** What a conversation screen keeps in cache: the loaded messages (oldest first) and the thread's settings. */
export interface ThreadState {
  messages: ThreadMessage[];
  /** Cursor of the next older page; null when the start of the conversation is loaded. */
  nextBefore: string | null;
  level: ThreadNotificationLevel;
  levelCustom: boolean;
  clubDefault: ThreadNotificationLevel;
}

export interface MentionPerson {
  id: string;
  name: string;
}

export const threadKey = (kind: ThreadKind, threadId: string) => `thread:${kind}:${threadId}`;

export function isPendingMessage(message: Pick<ThreadMessage, "id">) {
  return message.id.startsWith(OPTIMISTIC_PREFIX);
}

const time = (message: Pick<ThreadMessage, "created_at">) => Date.parse(message.created_at);

export function fetchThreadPage(
  supabase: DataSupabaseClient,
  kind: ThreadKind,
  threadId: string,
  before: string | null = null,
  pageSize = THREAD_PAGE_SIZE,
) {
  return callRpc<ThreadMessagesPage>(
    supabase,
    "thread_messages",
    { thread_kind: kind, thread_id: threadId, before, page_size: pageSize },
    "Não foi possível carregar a conversa.",
  );
}

export function postThreadMessage(
  supabase: DataSupabaseClient,
  kind: ThreadKind,
  threadId: string,
  body: string,
  replyTo: string | null,
  mentions: string[],
) {
  return callRpc<ThreadMessage>(
    supabase,
    "post_thread_message",
    { thread_kind: kind, thread_id: threadId, message_body: body, reply_to: replyTo, mentions },
    "Não foi possível enviar a mensagem. Tente novamente.",
  );
}

export function editThreadMessage(
  supabase: DataSupabaseClient,
  kind: ThreadKind,
  messageId: string,
  body: string,
  mentions: string[],
) {
  return callRpc<ThreadMessage>(
    supabase,
    "edit_thread_message",
    { thread_kind: kind, message_id: messageId, message_body: body, mentions },
    "Não foi possível editar a mensagem. Tente novamente.",
  );
}

export function deleteThreadMessage(supabase: DataSupabaseClient, kind: ThreadKind, messageId: string) {
  return callRpc<null>(
    supabase,
    "delete_thread_message",
    { thread_kind: kind, message_id: messageId },
    "Não foi possível apagar a mensagem. Tente novamente.",
  );
}

export function setThreadReaction(
  supabase: DataSupabaseClient,
  kind: ThreadKind,
  messageId: string,
  reaction: string,
  enabled: boolean,
) {
  return callRpc<boolean>(
    supabase,
    "set_thread_reaction",
    { thread_kind: kind, message_id: messageId, reaction, enabled },
    "Não foi possível reagir. Tente novamente.",
  );
}

/** `level = null` goes back to the club's default. Returns the level now in effect. */
export function setThreadLevel(
  supabase: DataSupabaseClient,
  kind: ThreadKind,
  threadId: string,
  level: ThreadNotificationLevel | null,
) {
  return callRpc<ThreadNotificationLevel>(
    supabase,
    "set_thread_notification_level",
    { thread_kind: kind, thread_id: threadId, level },
    "Não foi possível mudar as notificações desta conversa.",
  );
}

// ───── Cache edits ─────

export function emptyThread(): ThreadState {
  return { messages: [], nextBefore: null, level: "replies", levelCustom: false, clubDefault: "replies" };
}

/**
 * The newest page merged into what is already on screen. Older pages stay; inside the window the page
 * covers, the page wins (so deletions disappear); messages still being sent stay at the end unless the
 * page already brings them.
 */
export function mergeLatestPage(current: ThreadState | undefined, page: ThreadMessagesPage): ThreadState {
  const fresh = [...(page.items || [])].reverse();
  const settings = {
    level: page.notification_level,
    levelCustom: page.notification_level_custom,
    clubDefault: page.club_default_level,
  };
  if (!current) return { messages: fresh, nextBefore: page.next_before, ...settings };
  const freshIds = new Set(fresh.map((message) => message.id));
  const knownIds = new Set(current.messages.map((message) => message.id));
  const windowStart = page.next_before === null || !fresh.length ? Number.NEGATIVE_INFINITY : time(fresh[0]);
  const older = current.messages.filter(
    (message) => !isPendingMessage(message) && !freshIds.has(message.id) && time(message) < windowStart,
  );
  // An optimistic message is dropped once the page brings its saved twin (a message of the same
  // person, body and parent that was not on screen before).
  const arrived = fresh.filter((message) => !knownIds.has(message.id));
  const pending = current.messages.filter(
    (message) =>
      isPendingMessage(message) &&
      !arrived.some(
        (saved) =>
          saved.user_id === message.user_id && saved.body === message.body && saved.parent_id === message.parent_id,
      ),
  );
  return {
    messages: [...older, ...fresh, ...pending],
    nextBefore: older.length ? current.nextBefore : page.next_before,
    ...settings,
  };
}

/** An older page placed before what is loaded. */
export function prependOlderPage(current: ThreadState, page: ThreadMessagesPage): ThreadState {
  const known = new Set(current.messages.map((message) => message.id));
  const older = [...(page.items || [])].reverse().filter((message) => !known.has(message.id));
  return { ...current, messages: [...older, ...current.messages], nextBefore: page.next_before };
}

export function optimisticMessage(input: {
  kind: ThreadKind;
  threadId: string;
  clubId: string;
  author: ThreadMessage["author"];
  body: string;
  mentionIds: string[];
  parent: ThreadMessage | null;
}): ThreadMessage {
  return {
    id: `${OPTIMISTIC_PREFIX}${crypto.randomUUID()}`,
    thread_kind: input.kind,
    thread_id: input.threadId,
    club_id: input.clubId,
    user_id: input.author.id,
    parent_id: input.parent?.id ?? null,
    body: input.body,
    mentioned_user_ids: input.mentionIds,
    created_at: new Date().toISOString(),
    edited_at: null,
    deleted_at: null,
    author: input.author,
    parent: input.parent
      ? {
          id: input.parent.id,
          user_id: input.parent.user_id,
          name: input.parent.author.name,
          preview: mentionsToPlainText(input.parent.body).slice(0, 140),
          deleted: Boolean(input.parent.deleted_at),
        }
      : null,
    reactions: [],
  };
}

export function appendMessage(state: ThreadState, message: ThreadMessage): ThreadState {
  if (state.messages.some((item) => item.id === message.id)) return state;
  return { ...state, messages: [...state.messages, message] };
}

/** Swaps a message (an optimistic one for the saved one, or a saved one for its edited version). */
export function replaceMessage(state: ThreadState, id: string, message: ThreadMessage): ThreadState {
  const duplicate = id !== message.id && state.messages.some((item) => item.id === message.id);
  return {
    ...state,
    messages: duplicate
      ? state.messages.filter((item) => item.id !== id)
      : state.messages.map((item) => (item.id === id ? message : item)),
  };
}

export function patchMessage(
  state: ThreadState,
  id: string,
  patch: (message: ThreadMessage) => ThreadMessage,
): ThreadState {
  return { ...state, messages: state.messages.map((item) => (item.id === id ? patch(item) : item)) };
}

/**
 * Removes a message the way each kind of thread does: the cycle conversation drops the message and its
 * replies; a meeting conversation keeps an empty placeholder.
 */
export function removeMessage(state: ThreadState, kind: ThreadKind, id: string): ThreadState {
  if (kind === "meeting" && !isPendingMessage({ id }))
    return patchMessage(state, id, (message) => ({
      ...message,
      body: "",
      reactions: [],
      mentioned_user_ids: [],
      deleted_at: new Date().toISOString(),
    }));
  const gone = new Set([id]);
  // Replies of replies: keep walking until no new descendant shows up.
  for (let grew = true; grew;) {
    grew = false;
    for (const message of state.messages)
      if (message.parent_id && gone.has(message.parent_id) && !gone.has(message.id)) {
        gone.add(message.id);
        grew = true;
      }
  }
  return { ...state, messages: state.messages.filter((message) => !gone.has(message.id)) };
}

/** Sets whether `userId` reacted with `emoji` (idempotent, so it also serves as the rollback). */
export function withReaction(message: ThreadMessage, emoji: string, userId: string, enabled: boolean): ThreadMessage {
  const existing = message.reactions.find((reaction) => reaction.emoji === emoji);
  const others = (existing?.user_ids || []).filter((id) => id !== userId);
  const user_ids = enabled ? [...others, userId] : others;
  const next = { emoji, user_ids, count: user_ids.length, mine: enabled };
  const reactions = existing
    ? message.reactions.map((reaction) => (reaction.emoji === emoji ? next : reaction))
    : [...message.reactions, next];
  return { ...message, reactions: reactions.filter((reaction) => reaction.count > 0) };
}

// ───── Mentions in the composer ─────
// The field shows "@Ana Ribeiro"; the people picked are kept beside the text and turned into the
// stored markup (`@[Ana Ribeiro](uuid)`) only when the message is sent.

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The text typed plus the people picked, as the body to store and the ids to send. */
export function composeBody(text: string, picked: readonly MentionPerson[]) {
  let body = text.trim();
  const people = [...new Map(picked.map((person) => [person.id, person])).values()].sort(
    (left, right) => mentionName(right.name).length - mentionName(left.name).length,
  );
  for (const person of people) {
    const pattern = new RegExp(`@${escapeRegExp(mentionName(person.name))}(?![\\p{L}\\p{N}_])`, "gu");
    body = body.replace(pattern, () => mentionMarkup(person));
  }
  return { body, mentionIds: extractMentionIds(body) };
}

/** A stored body back into what the field shows, with the people it mentions (to edit a message). */
export function decomposeBody(body: string, activeIds: readonly string[]) {
  const picked: MentionPerson[] = [];
  for (const segment of parseMentions(body, activeIds))
    if (segment.type === "mention" && segment.active && !picked.some((person) => person.id === segment.id))
      picked.push({ id: segment.id, name: segment.name });
  return { text: mentionsToPlainText(body), picked };
}

export function previewText(body: string, max = 140) {
  const text = mentionsToPlainText(body).replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
