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

const time = (message: Pick<ThreadMessage, 'created_at'>) => Date.parse(message.created_at);

export function spoilerHint(spoiler: MessageSpoiler | null | undefined): string | null {
  return spoiler?.hint?.trim() || null;
}

export function sameSpoiler(message: Pick<ThreadMessage, 'spoiler' | 'spoiler_hint'>, spoiler: MessageSpoiler | null): boolean {
  return Boolean(message.spoiler) === Boolean(spoiler) && (message.spoiler_hint || null) === spoilerHint(spoiler);
}

export function emptyThread(): ThreadState {
  return { messages: [], nextBefore: null, level: 'replies', levelCustom: false, clubDefault: 'replies' };
}

export function mergeLatestPage(current: ThreadState | undefined, page: ThreadMessagesPage): ThreadState {
  const fresh = [...(page.items || [])].reverse();
  const settings = {
    level: page.notification_level,
    levelCustom: page.notification_level_custom,
    clubDefault: page.club_default_level,
  };
  if (!current) return { messages: fresh, nextBefore: page.next_before, ...settings };
  const freshIds = new Set(fresh.map(message => message.id));
  const knownIds = new Set(current.messages.map(message => message.id));
  const windowStart = page.next_before === null || !fresh.length ? Number.NEGATIVE_INFINITY : time(fresh[0]);
  const older = current.messages.filter(
    message => !isPendingMessage(message) && !freshIds.has(message.id) && time(message) < windowStart,
  );
  const arrived = fresh.filter(message => !knownIds.has(message.id));
  const pending = current.messages.filter(
    message =>
      isPendingMessage(message)
      && !arrived.some(saved => saved.user_id === message.user_id && saved.body === message.body && saved.parent_id === message.parent_id),
  );
  return {
    messages: [...older, ...fresh, ...pending],
    nextBefore: older.length ? current.nextBefore : page.next_before,
    ...settings,
  };
}

export function prependOlderPage(current: ThreadState, page: ThreadMessagesPage): ThreadState {
  const known = new Set(current.messages.map(message => message.id));
  const older = [...(page.items || [])].reverse().filter(message => !known.has(message.id));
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

export function replaceMessage(state: ThreadState, id: string, message: ThreadMessage): ThreadState {
  const duplicate = id !== message.id && state.messages.some(item => item.id === message.id);
  return {
    ...state,
    messages: duplicate
      ? state.messages.filter(item => item.id !== id)
      : state.messages.map(item => (item.id === id ? message : item)),
  };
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
  const gone = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const message of state.messages)
      if (message.parent_id && gone.has(message.parent_id) && !gone.has(message.id)) {
        gone.add(message.id);
        grew = true;
      }
  }
  return { ...state, messages: state.messages.filter(message => !gone.has(message.id)) };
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
