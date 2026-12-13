import {
  demoComments,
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
import { watchChanges } from './realtime';
import { untypedClient, type DataSupabaseClient } from './supabase';

async function rpc<T>(supabase: DataSupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await untypedClient(supabase).rpc(name, args);
  if (error) throw error;
  return data as T;
}

function spoilerArgs(spoiler: MessageSpoiler | null) {
  return { message_spoiler: Boolean(spoiler), message_spoiler_hint: spoilerHint(spoiler) };
}

export function readThreadPage(supabase: DataSupabaseClient, kind: ThreadKind, threadId: string, before: string | null = null, pageSize = THREAD_PAGE_SIZE) {
  return rpc<ThreadMessagesPage>(supabase, 'thread_messages', { thread_kind: kind, thread_id: threadId, before, page_size: pageSize });
}

export function postThreadMessage(
  supabase: DataSupabaseClient,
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
  supabase: DataSupabaseClient,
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

export function deleteThreadMessage(supabase: DataSupabaseClient, kind: ThreadKind, messageId: string) {
  return rpc<null>(supabase, 'delete_thread_message', { thread_kind: kind, message_id: messageId });
}

export function setThreadReaction(supabase: DataSupabaseClient, kind: ThreadKind, messageId: string, reaction: string, enabled: boolean) {
  return rpc<boolean>(supabase, 'set_thread_reaction', { thread_kind: kind, message_id: messageId, reaction, enabled });
}

export function setThreadLevel(supabase: DataSupabaseClient, kind: ThreadKind, threadId: string, level: ThreadNotificationLevel | null) {
  return rpc<ThreadNotificationLevel>(supabase, 'set_thread_notification_level', { thread_kind: kind, thread_id: threadId, level });
}

export interface ThreadChange {
  eventType: string;
  new: Record<string, unknown>;
  old: Record<string, unknown>;
}

export function threadChangeId(change: ThreadChange): string | null {
  const id = change.old.id ?? change.old.message_id ?? change.old.comment_id;
  return typeof id === 'string' ? id : null;
}

function reactedMessageId(change: ThreadChange): string | null {
  const row = change.eventType === 'DELETE' ? change.old : change.new;
  const id = row.message_id ?? row.comment_id;
  return typeof id === 'string' ? id : null;
}

export function threadChangeMatters(change: ThreadChange, loaded: readonly Pick<ThreadMessage, 'id'>[] | undefined): boolean {
  const reacted = reactedMessageId(change);
  if (reacted) return !loaded || loaded.some(message => message.id === reacted);
  if (change.eventType !== 'DELETE') return true;
  const id = threadChangeId(change);
  return id === null || !loaded || loaded.some(message => message.id === id);
}

export function threadTables(kind: ThreadKind, clubId: string, threadId: string) {
  return kind === 'cycle'
    ? { messages: 'club_comments', reactions: 'comment_reactions', messageFilter: `cycle_id=eq.${threadId}`, reactionFilter: `cycle_id=eq.${threadId}` }
    : { messages: 'club_messages', reactions: 'club_message_reactions', messageFilter: `thread_id=eq.${threadId}`, reactionFilter: `club_id=eq.${clubId}` };
}

export function subscribeThread(
  supabase: DataSupabaseClient,
  target: { kind: ThreadKind; threadId: string; clubId: string },
  onChange: (change: ThreadChange) => void,
): () => void {
  const tables = threadTables(target.kind, target.clubId, target.threadId);
  return watchChanges(supabase, [
    { event: '*', table: tables.messages, filter: tables.messageFilter },
    { event: '*', table: tables.reactions, filter: tables.reactionFilter },
  ], { onChange });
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
