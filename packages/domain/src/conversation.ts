import { extractMentionIds, mentionMarkup, mentionName, mentionsToPlainText, parseMentions } from './mentions';
import type { ThreadKind, ThreadMessage, ThreadMessagesPage, ThreadNotificationLevel } from './notifications';
import { groupThreadMessages } from './notifications';
import { spoilerNotificationLabel, spoilerTagLabel } from './labels';

export const THREAD_PAGE_SIZE = 50;
export const CONVERSATION_PREVIEW_SIZE = 3;
const OPTIMISTIC_PREFIX = 'optimistic-';

export interface ThreadState {
  messages: ThreadMessage[];
  nextBefore: string | null;
  level: ThreadNotificationLevel;
  levelCustom: boolean;
  clubDefault: ThreadNotificationLevel;
  syncedAt: string | null;
  removed: readonly string[];
}

export interface RefreshedMessages {
  asked: readonly string[];
  items: readonly ThreadMessage[];
}

export interface MentionPerson {
  id: string;
  name: string;
}

export interface MessageSpoiler {
  hint: string | null;
}

export function isPendingMessage(message: Pick<ThreadMessage, 'id'>): boolean {
  return message.id.startsWith(OPTIMISTIC_PREFIX);
}

function compareInstants(left: string, right: string): number {
  const micros = (at: string) => Number((/\.(\d+)/.exec(at)?.[1] ?? '').padEnd(6, '0').slice(3, 6));
  return Date.parse(left) - Date.parse(right) || micros(left) - micros(right);
}

type Placed = Pick<ThreadMessage, 'id' | 'created_at'>;

function compareMessages(left: Placed, right: Placed): number {
  return compareInstants(left.created_at, right.created_at) || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
}

export function spoilerHint(spoiler: MessageSpoiler | null | undefined): string | null {
  return spoiler?.hint?.trim() || null;
}

export function sameSpoiler(message: Pick<ThreadMessage, 'spoiler' | 'spoiler_hint'>, spoiler: MessageSpoiler | null): boolean {
  return Boolean(message.spoiler) === Boolean(spoiler) && (message.spoiler_hint || null) === spoilerHint(spoiler);
}

export function emptyThread(): ThreadState {
  return { messages: [], nextBefore: null, level: 'replies', levelCustom: false, clubDefault: 'replies', syncedAt: null, removed: [] };
}

function withReplies(messages: readonly ThreadMessage[], ids: readonly string[]): Set<string> {
  const gone = new Set(ids);
  for (let size = -1; size !== gone.size;) {
    size = gone.size;
    for (const message of messages) if (message.parent_id && gone.has(message.parent_id)) gone.add(message.id);
  }
  return gone;
}

function withoutRemoved(messages: readonly ThreadMessage[], removed: readonly string[]): ThreadMessage[] {
  if (!removed.length) return [...messages];
  const gone = withReplies(messages, removed);
  return messages.filter(message => !gone.has(message.id));
}

function placeMessage(messages: readonly ThreadMessage[], message: ThreadMessage): ThreadMessage[] {
  let at = messages.length;
  while (at > 0 && (isPendingMessage(messages[at - 1]) || compareMessages(messages[at - 1], message) > 0)) at -= 1;
  return [...messages.slice(0, at), message, ...messages.slice(at)];
}

function withoutArrived(messages: readonly ThreadMessage[], arrived: readonly ThreadMessage[]): ThreadMessage[] {
  const left = [...messages];
  for (const saved of arrived) {
    const at = left.findIndex(message => isPendingMessage(message) && message.user_id === saved.user_id && message.body === saved.body && message.parent_id === saved.parent_id);
    if (at >= 0) left.splice(at, 1);
  }
  return left;
}

function newestInstant(known: string | null, messages: readonly ThreadMessage[]): string | null {
  return messages.reduce<string | null>((newest, { created_at }) => (newest === null || compareInstants(created_at, newest) > 0 ? created_at : newest), known);
}

export function messagesBeyondPage(current: ThreadState | undefined, page: ThreadMessagesPage): ThreadMessage[] {
  const oldest = page.items?.at(-1);
  if (!current || !oldest || page.next_before === null) return [];
  if (current.syncedAt === null || compareInstants(oldest.created_at, current.syncedAt) > 0) return [];
  return current.messages.filter(message => !isPendingMessage(message) && compareMessages(message, oldest) < 0);
}

export function mergeLatestPage(current: ThreadState | undefined, page: ThreadMessagesPage, refreshed: RefreshedMessages = { asked: [], items: [] }): ThreadState {
  const removed = current?.removed ?? [];
  const fresh = withoutRemoved([...(page.items || [])].reverse(), removed);
  const shared = {
    level: page.notification_level,
    levelCustom: page.notification_level_custom,
    clubDefault: page.club_default_level,
    syncedAt: newestInstant(null, page.items || []),
    removed,
  };
  if (!current) return { messages: fresh, nextBefore: page.next_before, ...shared };
  const asked = new Set(refreshed.asked);
  const renewed = new Map(refreshed.items.map(message => [message.id, message]));
  const older = messagesBeyondPage(current, page).flatMap(message => renewed.get(message.id) ?? (asked.has(message.id) ? [] : [message]));
  const known = new Set(current.messages.map(message => message.id));
  const pending = withoutArrived(current.messages.filter(isPendingMessage), fresh.filter(message => !known.has(message.id)));
  return {
    messages: [...older, ...fresh, ...pending],
    nextBefore: older.length ? current.nextBefore : page.next_before,
    ...shared,
  };
}

export function mergeMessages(state: ThreadState, items: readonly ThreadMessage[]): ThreadState {
  const readable = withoutRemoved(items, state.removed);
  const known = new Set(state.messages.map(message => message.id));
  const first = state.messages.find(message => !isPendingMessage(message));
  const arrived = readable.filter(message => !known.has(message.id) && !(state.nextBefore !== null && first && compareMessages(message, first) < 0));
  const updates = new Map(readable.map(message => [message.id, message]));
  const kept = withoutArrived(state.messages, arrived).map(message => updates.get(message.id) ?? message);
  return { ...state, messages: arrived.reduce(placeMessage, kept), syncedAt: newestInstant(state.syncedAt, arrived) };
}

export function prependOlderPage(current: ThreadState, page: ThreadMessagesPage, cursor: string | null = current.nextBefore): ThreadState {
  if (cursor !== current.nextBefore) return current;
  const known = new Set(current.messages.map(message => message.id));
  const older = withoutRemoved([...(page.items || [])].reverse(), current.removed).filter(message => !known.has(message.id));
  return { ...current, messages: [...older, ...current.messages], nextBefore: page.next_before };
}

export interface OptimisticMessageInput {
  uuid: string;
  now?: Date;
  kind: ThreadKind;
  threadId: string;
  clubId: string;
  author: ThreadMessage['author'];
  body: string;
  mentionIds: string[];
  parent: ThreadMessage | null;
  spoiler?: MessageSpoiler | null;
}

export function optimisticMessage(input: OptimisticMessageInput): ThreadMessage {
  return {
    id: `${OPTIMISTIC_PREFIX}${input.uuid}`,
    thread_kind: input.kind,
    thread_id: input.threadId,
    club_id: input.clubId,
    user_id: input.author.id,
    parent_id: input.parent?.id ?? null,
    body: input.body,
    mentioned_user_ids: input.mentionIds,
    created_at: (input.now ?? new Date()).toISOString(),
    edited_at: null,
    deleted_at: null,
    spoiler: Boolean(input.spoiler),
    spoiler_hint: spoilerHint(input.spoiler),
    author: input.author,
    parent: input.parent
      ? {
          id: input.parent.id,
          user_id: input.parent.user_id,
          name: input.parent.author.name,
          preview: input.parent.spoiler
            ? spoilerNotificationLabel(input.parent.spoiler_hint ?? null)
            : mentionsToPlainText(input.parent.body).slice(0, 140),
          deleted: Boolean(input.parent.deleted_at),
          spoiler: Boolean(input.parent.spoiler),
        }
      : null,
    reactions: [],
  };
}

export function appendMessage(state: ThreadState, message: ThreadMessage): ThreadState {
  if (state.messages.some(item => item.id === message.id)) return state;
  return { ...state, messages: [...state.messages, message] };
}

export function settleMessage(state: ThreadState, pendingId: string, saved: ThreadMessage): ThreadState {
  const messages = state.messages.filter(item => item.id !== pendingId);
  const present = messages.some(item => item.id === saved.id) || state.removed.includes(saved.id);
  return { ...state, messages: present ? messages : placeMessage(messages, saved) };
}

export function dropMessage(state: ThreadState, id: string): ThreadState {
  return { ...state, messages: state.messages.filter(item => item.id !== id) };
}

export function patchMessage(state: ThreadState, id: string, patch: (message: ThreadMessage) => ThreadMessage): ThreadState {
  return { ...state, messages: state.messages.map(item => (item.id === id ? patch(item) : item)) };
}

export function removeMessage(state: ThreadState, kind: ThreadKind, id: string, now = new Date()): ThreadState {
  if (kind === 'meeting' && !isPendingMessage({ id }))
    return patchMessage(state, id, message => ({
      ...message,
      body: '',
      reactions: [],
      mentioned_user_ids: [],
      deleted_at: now.toISOString(),
    }));
  const gone = withReplies(state.messages, [id]);
  return { ...state, messages: state.messages.filter(message => !gone.has(message.id)), removed: [...new Set([...state.removed, ...gone])] };
}

export function withReaction(message: ThreadMessage, emoji: string, userId: string, enabled: boolean): ThreadMessage {
  const existing = message.reactions.find(reaction => reaction.emoji === emoji);
  const others = (existing?.user_ids || []).filter(id => id !== userId);
  const user_ids = enabled ? [...others, userId] : others;
  const next = { emoji, user_ids, count: user_ids.length, mine: enabled };
  const reactions = existing
    ? message.reactions.map(reaction => (reaction.emoji === emoji ? next : reaction))
    : [...message.reactions, next];
  return { ...message, reactions: reactions.filter(reaction => reaction.count > 0) };
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function composeBody(text: string, picked: readonly MentionPerson[]): { body: string; mentionIds: string[] } {
  let body = text.trim();
  const people = [...new Map(picked.map(person => [person.id, person])).values()].sort(
    (left, right) => mentionName(right.name).length - mentionName(left.name).length,
  );
  for (const person of people) {
    const pattern = new RegExp(`@${escapeRegExp(mentionName(person.name))}(?![\\p{L}\\p{N}_])`, 'gu');
    body = body.replace(pattern, () => mentionMarkup(person));
  }
  return { body, mentionIds: extractMentionIds(body) };
}

export function decomposeBody(body: string, activeIds: readonly string[]): { text: string; picked: MentionPerson[] } {
  const picked: MentionPerson[] = [];
  for (const segment of parseMentions(body, activeIds))
    if (segment.type === 'mention' && segment.active && !picked.some(person => person.id === segment.id))
      picked.push({ id: segment.id, name: segment.name });
  return { text: mentionsToPlainText(body), picked };
}

export function previewText(body: string, max = 140): string {
  const text = mentionsToPlainText(body).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function messagePreviewText(message: Pick<ThreadMessage, 'body' | 'spoiler' | 'spoiler_hint'>, max = 140): string {
  return message.spoiler ? spoilerTagLabel(message.spoiler_hint ?? null) : previewText(message.body, max);
}

export interface ThreadMessageGroup<T> {
  items: T[];
  newDay: boolean;
}

export function threadDayGroups<T extends Pick<ThreadMessage, 'user_id' | 'created_at'>>(messages: readonly T[]): ThreadMessageGroup<T>[] {
  const groups: ThreadMessageGroup<T>[] = [];
  let lastDay = '';
  for (const items of groupThreadMessages(messages)) {
    const day = new Date(items[0].created_at).toDateString();
    groups.push({ items, newDay: day !== lastDay });
    lastDay = day;
  }
  return groups;
}

export function conversationPreview<T extends Pick<ThreadMessage, 'deleted_at'>>(messages: readonly T[], limit = CONVERSATION_PREVIEW_SIZE): T[] {
  return limit > 0 ? messages.filter(message => !message.deleted_at).slice(-limit) : [];
}
