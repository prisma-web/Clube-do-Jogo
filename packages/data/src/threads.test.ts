import assert from 'node:assert/strict';
import test from 'node:test';
import { demoComments } from '@clube-do-jogo/domain/demo';
import type { ChangeListener, TableChange } from './realtime';
import type { DataSupabaseClient } from './supabase';
import {
  demoThread,
  editThreadMessage,
  postThreadMessage,
  readThreadMessages,
  readThreadPage,
  setThreadLevel,
  setThreadReaction,
  subscribeThread,
  threadChangeEffect,
  threadTables,
  type ThreadChange,
} from './threads';

function recorder(result: { data?: unknown; error?: unknown } = {}) {
  const calls: Array<{ name: string; args: unknown }> = [];
  const supabase = {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args });
      return { data: result.data ?? null, error: result.error ?? null };
    },
  } as unknown as DataSupabaseClient;
  return { supabase, calls };
}

test('conversa: cada ação chama o RPC da conversa com os nomes de argumento do banco', async () => {
  const { supabase, calls } = recorder();
  await readThreadPage(supabase, 'cycle', 'c1');
  await readThreadMessages(supabase, 'cycle', 'c1', ['m1', 'm2']);
  await postThreadMessage(supabase, 'club', 't1', 'oi @Bia', 'm0', ['bia'], { hint: ' final ' });
  await postThreadMessage(supabase, 'club', 't1', 'sem spoiler', null, []);
  await editThreadMessage(supabase, 'club', 'm1', 'editado', []);
  await editThreadMessage(supabase, 'club', 'm1', 'editado', [], null);
  await setThreadReaction(supabase, 'cycle', 'm1', '🔥', true);
  await setThreadLevel(supabase, 'club', 't1', null);
  assert.deepEqual(calls, [
    { name: 'thread_messages', args: { thread_kind: 'cycle', thread_id: 'c1', before: null, page_size: 50 } },
    { name: 'thread_message_items', args: { target_kind: 'cycle', target_thread: 'c1', target_ids: ['m1', 'm2'], page_size: 2 } },
    { name: 'post_thread_message', args: { thread_kind: 'club', thread_id: 't1', message_body: 'oi @Bia', reply_to: 'm0', mentions: ['bia'], message_spoiler: true, message_spoiler_hint: 'final' } },
    { name: 'post_thread_message', args: { thread_kind: 'club', thread_id: 't1', message_body: 'sem spoiler', reply_to: null, mentions: [] } },
    { name: 'edit_thread_message', args: { thread_kind: 'club', message_id: 'm1', message_body: 'editado', mentions: [] } },
    { name: 'edit_thread_message', args: { thread_kind: 'club', message_id: 'm1', message_body: 'editado', mentions: [], message_spoiler: false, message_spoiler_hint: null } },
    { name: 'set_thread_reaction', args: { thread_kind: 'cycle', message_id: 'm1', reaction: '🔥', enabled: true } },
    { name: 'set_thread_notification_level', args: { thread_kind: 'club', thread_id: 't1', level: null } },
  ]);
});

test('conversa: o erro do banco sobe para quem chamou', async () => {
  const { supabase } = recorder({ error: { code: '42501', message: 'membership required' } });
  await assert.rejects(readThreadPage(supabase, 'club', 't1'), { code: '42501' });
});

test('conversa ao vivo: ciclo escuta só o próprio ciclo; conversa solta escuta só a própria conversa', () => {
  assert.deepEqual(threadTables('cycle', 'k1', 'c1'), { messages: 'club_comments', reactions: 'comment_reactions', messageFilter: 'cycle_id=eq.c1', reactionFilter: 'cycle_id=eq.c1' });
  assert.deepEqual(threadTables('club', 'k1', 't1'), { messages: 'club_messages', reactions: 'club_message_reactions', messageFilter: 'thread_id=eq.t1', reactionFilter: 'club_id=eq.k1' });
});

test('conversa ao vivo: cada evento diz qual mensagem mudou e como', () => {
  const change = (eventType: string, table: string, row: Record<string, unknown>) =>
    threadChangeEffect(eventType === 'DELETE' ? { eventType, table, new: {}, old: row } : { eventType, table, new: row, old: {} });
  assert.deepEqual(change('INSERT', 'club_messages', { id: 'm1' }), { type: 'posted', id: 'm1' });
  assert.deepEqual(change('UPDATE', 'club_comments', { id: 'm1' }), { type: 'changed', id: 'm1' });
  assert.deepEqual(change('DELETE', 'club_comments', { id: 'm1' }), { type: 'removed', id: 'm1' });
  assert.deepEqual(change('INSERT', 'club_message_reactions', { id: 'r1', message_id: 'm1' }), { type: 'reacted', id: 'm1' });
  assert.deepEqual(change('DELETE', 'comment_reactions', { id: 'r1', comment_id: 'm1' }), { type: 'reacted', id: 'm1' });
});

test('conversa ao vivo: a mensagem que vem no evento só vale se for a dele, da conversa aberta e completa', () => {
  let listener: ChangeListener | undefined;
  const heard: ThreadChange[] = [];
  const realtime = { watch: (_bindings: unknown, next: ChangeListener) => { listener = next; return () => undefined; } };
  subscribeThread(realtime, { kind: 'cycle', threadId: 'c1', clubId: 'k1' }, change => heard.push(change));
  const insert = { eventType: 'INSERT', table: 'club_comments', new: { id: 'm1' }, old: {} } as unknown as TableChange;
  const item = { ...demoThread('cycle', 'c1').messages[0], id: 'm1' };
  listener?.onChange(insert, item);
  assert.deepEqual(heard.pop(), { ...insert, message: item });
  for (const wrong of [
    undefined, { ...item, id: 'm2' }, { ...item, thread_id: 'c2' }, { ...item, thread_kind: 'meeting' }, { ...item, body: null }, { ...item, created_at: 1 }, { ...item, user_id: undefined },
    { ...item, author: null }, { ...item, author: { id: 'ana' } }, { ...item, reactions: {} }, { ...item, mentioned_user_ids: null }, { ...item, parent_id: 'm0', parent: null }, { ...item, parent: { id: 'm0' } },
  ]) {
    listener?.onChange(insert, wrong);
    assert.equal(heard.pop()?.message, undefined, JSON.stringify(wrong));
  }
  listener?.onChange({ ...insert, eventType: 'UPDATE' } as TableChange, item);
  assert.equal(heard.pop()?.message, undefined, 'only a new message brings its content');
});

test('conversa ao vivo: evento sem a mensagem não diz o que mudou', () => {
  assert.deepEqual(threadChangeEffect({ eventType: 'DELETE', table: 'comment_reactions', new: {}, old: { id: 'r1' } }), { type: 'unknown' });
  assert.deepEqual(threadChangeEffect({ eventType: 'DELETE', table: 'club_messages', new: {}, old: {} }), { type: 'unknown' });
});

test('conversa na demonstração: comentários e respostas em ordem, com citação e reações', () => {
  const state = demoThread('cycle', 'demo-2026-12');
  const all = demoComments.flatMap(comment => [comment, ...comment.replies]);
  assert.equal(state.messages.length, all.length);
  assert.deepEqual(state.messages.map(message => message.created_at), [...state.messages.map(message => message.created_at)].sort());
  const replies = state.messages.filter(message => message.parent_id);
  assert.ok(replies.length > 0);
  assert.ok(replies.every(message => message.parent?.id === message.parent_id));
  assert.ok(state.messages.every(message => message.thread_id === 'demo-2026-12' && message.thread_kind === 'cycle'));
});
