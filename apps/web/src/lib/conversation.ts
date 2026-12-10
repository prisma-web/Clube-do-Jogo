import type { DataSupabaseClient } from "@clube-do-jogo/data";
import {
  spoilerHint,
  THREAD_PAGE_SIZE,
  type MessageSpoiler,
  type ThreadKind,
  type ThreadMessage,
  type ThreadMessagesPage,
  type ThreadNotificationLevel,
} from "@clube-do-jogo/domain";
import { callRpc } from "./club-rpc";

export const threadKey = (kind: ThreadKind, threadId: string) => `thread:${kind}:${threadId}`;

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

function spoilerArgs(spoiler: MessageSpoiler | null) {
  return { message_spoiler: Boolean(spoiler), message_spoiler_hint: spoilerHint(spoiler) };
}

export function postThreadMessage(
  supabase: DataSupabaseClient,
  kind: ThreadKind,
  threadId: string,
  body: string,
  replyTo: string | null,
  mentions: string[],
  spoiler: MessageSpoiler | null = null,
) {
  return callRpc<ThreadMessage>(
    supabase,
    "post_thread_message",
    { thread_kind: kind, thread_id: threadId, message_body: body, reply_to: replyTo, mentions, ...(spoiler && spoilerArgs(spoiler)) },
    "Não foi possível enviar a mensagem. Tente novamente.",
  );
}

export function editThreadMessage(
  supabase: DataSupabaseClient,
  kind: ThreadKind,
  messageId: string,
  body: string,
  mentions: string[],
  spoiler?: MessageSpoiler | null,
) {
  return callRpc<ThreadMessage>(
    supabase,
    "edit_thread_message",
    { thread_kind: kind, message_id: messageId, message_body: body, mentions, ...(spoiler !== undefined && spoilerArgs(spoiler)) },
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
