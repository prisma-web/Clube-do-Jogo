import assert from 'node:assert/strict';
import test from 'node:test';
import { demoComments } from '@clube-do-jogo/domain/demo';
import type { DataSupabaseClient } from './supabase';
import {
  demoThread,
  editThreadMessage,
  postThreadMessage,
  readThreadPage,
  setThreadLevel,
  setThreadReaction,
  threadChangeMatters,
  threadTables,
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
  await postThreadMessage(supabase, 'club', 't1', 'oi @Bia', 'm0', ['bia'], { hint: ' final ' });
  await postThreadMessage(supabase, 'club', 't1', 'sem spoiler', null, []);
  await editThreadMessage(supabase, 'club', 'm1', 'editado', []);
  await editThreadMessage(supabase, 'club', 'm1', 'editado', [], null);
  await setThreadReaction(supabase, 'cycle', 'm1', '🔥', true);
  await setThreadLevel(supabase, 'club', 't1', null);
  assert.deepEqual(calls, [
    { name: 'thread_messages', args: { thread_kind: 'cycle', thread_id: 'c1', before: null, page_size: 50 } },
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

test('conversa ao vivo: apagar algo que não está na tela não recarrega', () => {
  const loaded = [{ id: 'm1' }];
  const message = (eventType: string, old: Record<string, unknown>, row: Record<string, unknown> = {}) => ({ eventType, table: 'club_messages', new: row, old });
  assert.equal(threadChangeMatters(message('INSERT', {}, { id: 'm2' }), loaded), true);
  assert.equal(threadChangeMatters(message('DELETE', { id: 'm1' }), loaded), true);
  assert.equal(threadChangeMatters(message('DELETE', { id: 'm9' }), loaded), false);
  assert.equal(threadChangeMatters(message('DELETE', {}), loaded), true);
  assert.equal(threadChangeMatters(message('DELETE', { id: 'm9' }), undefined), true);
});

test('conversa ao vivo: reação em mensagem de outra conversa do clube não recarrega', () => {
  const loaded = [{ id: 'm1' }];
  const reaction = (eventType: string, row: Record<string, unknown>, table = 'club_message_reactions') =>
    eventType === 'DELETE' ? { eventType, table, new: {}, old: row } : { eventType, table, new: row, old: {} };
  assert.equal(threadChangeMatters(reaction('INSERT', { id: 'r1', message_id: 'm1' }), loaded), true);
  assert.equal(threadChangeMatters(reaction('INSERT', { id: 'r2', message_id: 'outra' }), loaded), false);
  assert.equal(threadChangeMatters(reaction('INSERT', { id: 'r3', comment_id: 'm1' }, 'comment_reactions'), loaded), true);
  assert.equal(threadChangeMatters(reaction('INSERT', { id: 'r4', message_id: 'outra' }), undefined), true);
  assert.equal(threadChangeMatters(reaction('DELETE', { id: 'r5', message_id: 'outra' }), loaded), false);
});

test('conversa ao vivo: reação removida sem a mensagem no evento ainda recarrega', () => {
  const loaded = [{ id: 'm1' }];
  assert.equal(threadChangeMatters({ eventType: 'DELETE', table: 'club_message_reactions', new: {}, old: { id: 'r1' } }, loaded), true);
  assert.equal(threadChangeMatters({ eventType: 'DELETE', table: 'comment_reactions', new: {}, old: { id: 'r2' } }, loaded), true);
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
