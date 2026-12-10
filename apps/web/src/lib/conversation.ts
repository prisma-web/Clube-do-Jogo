import {
  deleteThreadMessage as deleteMessage,
  editThreadMessage as editMessage,
  postThreadMessage as postMessage,
  readThreadPage,
  setThreadLevel as saveLevel,
  setThreadReaction as saveReaction,
  type DataSupabaseClient,
} from "@clube-do-jogo/data";
import type { MessageSpoiler, ThreadKind, ThreadNotificationLevel } from "@clube-do-jogo/domain";
import { clubRpcError } from "./club-rpc";

async function rpc<T>(call: () => Promise<T>, fallback: string): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw clubRpcError(error, fallback);
  }
}

export function fetchThreadPage(supabase: DataSupabaseClient, kind: ThreadKind, threadId: string, before: string | null = null) {
  return rpc(() => readThreadPage(supabase, kind, threadId, before), "Não foi possível carregar a conversa.");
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
  return rpc(
    () => postMessage(supabase, kind, threadId, body, replyTo, mentions, spoiler),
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
  return rpc(
    () => editMessage(supabase, kind, messageId, body, mentions, spoiler),
    "Não foi possível editar a mensagem. Tente novamente.",
  );
}

export function deleteThreadMessage(supabase: DataSupabaseClient, kind: ThreadKind, messageId: string) {
  return rpc(() => deleteMessage(supabase, kind, messageId), "Não foi possível apagar a mensagem. Tente novamente.");
}

export function setThreadReaction(supabase: DataSupabaseClient, kind: ThreadKind, messageId: string, reaction: string, enabled: boolean) {
  return rpc(() => saveReaction(supabase, kind, messageId, reaction, enabled), "Não foi possível reagir. Tente novamente.");
}

export function setThreadLevel(supabase: DataSupabaseClient, kind: ThreadKind, threadId: string, level: ThreadNotificationLevel | null) {
  return rpc(() => saveLevel(supabase, kind, threadId, level), "Não foi possível mudar as notificações desta conversa.");
}
