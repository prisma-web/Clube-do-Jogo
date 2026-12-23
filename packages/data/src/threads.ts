import {
  emptyThread,
  spoilerHint,
  THREAD_PAGE_SIZE,
  type ClubComment,
  type MessageSpoiler,
  type ThreadKind,
  type ThreadMessage,
  type ThreadMessagesPage,
  type ThreadNotificationLevel,
  type ThreadState,
} from '@clube-do-jogo/domain';
import { demoComments } from '@clube-do-jogo/domain/demo';
import type { DatabasePort, RealtimePort } from './port';
import { untypedClient } from './supabase';

async function rpc<T>(supabase: DatabasePort, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await untypedClient(supabase).rpc(name, args);
  if (error) throw error;
  return data as T;
}

function spoilerArgs(spoiler: MessageSpoiler | null) {
  return { message_spoiler: Boolean(spoiler), message_spoiler_hint: spoilerHint(spoiler) };
}

export function readThreadPage(supabase: DatabasePort, kind: ThreadKind, threadId: string, before: string | null = null, pageSize = THREAD_PAGE_SIZE) {
  return rpc<ThreadMessagesPage>(supabase, 'thread_messages', { thread_kind: kind, thread_id: threadId, before, page_size: pageSize });
}

export const THREAD_READ_LIMIT = 200;

export function readThreadMessages(supabase: DatabasePort, kind: ThreadKind, threadId: string, ids: readonly string[]) {
  return rpc<ThreadMessage[]>(supabase, 'thread_message_items', { target_kind: kind, target_thread: threadId, target_ids: ids, page_size: ids.length });
}

export function postThreadMessage(
  supabase: DatabasePort,
  kind: ThreadKind,
  threadId: string,
  body: string,
  replyTo: string | null,
  mentions: readonly string[],
  spoiler: MessageSpoiler | null = null,
) {
  return rpc<ThreadMessage>(supabase, 'post_thread_message', {
    thread_kind: kind,
    thread_id: threadId,
    message_body: body,
    reply_to: replyTo,
    mentions,
    ...(spoiler && spoilerArgs(spoiler)),
  });
}

export function editThreadMessage(
  supabase: DatabasePort,
  kind: ThreadKind,
  messageId: string,
  body: string,
  mentions: readonly string[],
  spoiler?: MessageSpoiler | null,
) {
  return rpc<ThreadMessage>(supabase, 'edit_thread_message', {
    thread_kind: kind,
    message_id: messageId,
    message_body: body,
    mentions,
    ...(spoiler !== undefined && spoilerArgs(spoiler)),
  });
}

export function deleteThreadMessage(supabase: DatabasePort, kind: ThreadKind, messageId: string) {
  return rpc<null>(supabase, 'delete_thread_message', { thread_kind: kind, message_id: messageId });
}

export function setThreadReaction(supabase: DatabasePort, kind: ThreadKind, messageId: string, reaction: string, enabled: boolean) {
  return rpc<boolean>(supabase, 'set_thread_reaction', { thread_kind: kind, message_id: messageId, reaction, enabled });
}

export function setThreadLevel(supabase: DatabasePort, kind: ThreadKind, threadId: string, level: ThreadNotificationLevel | null) {
  return rpc<ThreadNotificationLevel>(supabase, 'set_thread_notification_level', { thread_kind: kind, thread_id: threadId, level });
}

export interface ThreadChange {
  eventType: string;
  table: string;
  new: Record<string, unknown>;
  old: Record<string, unknown>;
  message?: ThreadMessage;
}

const REACTION_TABLES: ReadonlySet<string> = new Set(['club_message_reactions', 'comment_reactions']);

export type ThreadChangeEffect =
  | { type: 'posted' | 'changed' | 'reacted' | 'removed'; id: string }
  | { type: 'unknown' };

export function threadChangeEffect(change: ThreadChange): ThreadChangeEffect {
  const deleted = change.eventType === 'DELETE';
  const row = deleted ? change.old : change.new;
  const reaction = REACTION_TABLES.has(change.table);
  const id = reaction ? row.message_id ?? row.comment_id : row.id;
  if (typeof id !== 'string') return { type: 'unknown' };
  if (reaction) return { type: 'reacted', id };
  return { type: deleted ? 'removed' : change.eventType === 'INSERT' ? 'posted' : 'changed', id };
}

export function threadTables(kind: ThreadKind, clubId: string, threadId: string) {
  return kind === 'cycle'
    ? { messages: 'club_comments', reactions: 'comment_reactions', messageFilter: `cycle_id=eq.${threadId}`, reactionFilter: `cycle_id=eq.${threadId}` }
    : { messages: 'club_messages', reactions: 'club_message_reactions', messageFilter: `thread_id=eq.${threadId}`, reactionFilter: `club_id=eq.${clubId}` };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const hasText = (row: unknown, keys: readonly string[]) => isRecord(row) && keys.every(key => typeof row[key] === 'string');

function isMessageOf(target: { kind: ThreadKind; threadId: string }, message: Record<string, unknown>): boolean {
  return message.thread_kind === target.kind && message.thread_id === target.threadId
    && hasText(message, ['id', 'club_id', 'user_id', 'body', 'created_at']) && hasText(message.author, ['id', 'name'])
    && Array.isArray(message.reactions) && Array.isArray(message.mentioned_user_ids)
    && (message.parent_id ? hasText(message.parent, ['id', 'user_id', 'name', 'preview']) : message.parent === null);
}

export function subscribeThread(
  realtime: RealtimePort,
  target: { kind: ThreadKind; threadId: string; clubId: string },
  onChange: (change: ThreadChange) => void,
  onStatus?: (status: string) => void,
): () => void {
  const tables = threadTables(target.kind, target.clubId, target.threadId);
  return realtime.watch([
    { event: '*', table: tables.messages, filter: tables.messageFilter },
    { event: '*', table: tables.reactions, filter: tables.reactionFilter },
  ], {
    onChange(change, message) {
      const carries = message && change.eventType === 'INSERT' && change.table === tables.messages && message.id === change.new.id && isMessageOf(target, message);
      onChange(carries ? { ...change, message: message as unknown as ThreadMessage } : change);
    },
    onStatus,
  });
}

export function demoThread(kind: ThreadKind, threadId: string, comments: readonly ClubComment[] = demoComments): ThreadState {
  const messages = comments
    .flatMap(comment => [comment, ...comment.replies])
    .sort((left, right) => left.created_at.localeCompare(right.created_at))
    .map((comment): ThreadMessage => {
      const parent = comment.parent_id ? comments.find(item => item.id === comment.parent_id) : null;
      return {
        id: comment.id,
        thread_kind: kind,
        thread_id: threadId,
        club_id: 'demo',
        user_id: comment.user_id,
        parent_id: comment.parent_id,
        body: comment.body,
        mentioned_user_ids: [],
        created_at: comment.created_at,
        edited_at: null,
        deleted_at: null,
        author: {
          id: comment.user_id,
          name: comment.profile?.name || 'Membro',
          avatar_url: comment.profile?.avatar_url || null,
          avatar_crop: comment.profile?.avatar_crop || null,
        },
        parent: parent
          ? { id: parent.id, user_id: parent.user_id, name: parent.profile?.name || 'Membro', preview: parent.body.slice(0, 140), deleted: false }
          : null,
        reactions: comment.reactions.map(reaction => ({
          emoji: reaction.emoji,
          count: reaction.users.length,
          mine: reaction.reactedByMe,
          user_ids: reaction.users.map(person => person.id),
        })),
      };
    });
  return { ...emptyThread(), messages };
}
