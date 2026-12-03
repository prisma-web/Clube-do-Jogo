import assert from 'node:assert/strict';
import test from 'node:test';
import {
  groupThreadMessages, isNotificationKind, isThreadNotificationLevel, messageNotificationKind, notificationGroup, notificationText,
  NOTIFICATION_KINDS, THREAD_NOTIFICATION_LEVELS, unreadCount,
} from './notifications';

test('notification level decides what a message notifies', () => {
  const table = (['all', 'replies', 'mentions', 'muted'] as const).map(level =>
    (['mention', 'reply', 'other'] as const).map(relation => messageNotificationKind(level, relation)));
  assert.deepEqual(table, [
    ['message_mention', 'message_reply', 'message_new'],
    ['message_mention', 'message_reply', null],
    ['message_mention', null, null],
    [null, null, null],
  ]);
  assert.deepEqual(THREAD_NOTIFICATION_LEVELS.map(l => l.level), ['all', 'replies', 'mentions', 'muted']);
  assert.equal(isThreadNotificationLevel('replies'), true);
  assert.equal(isThreadNotificationLevel('loud'), false);
});

test('kinds, groups and the Atividade line', () => {
  assert.equal(NOTIFICATION_KINDS.length, new Set(NOTIFICATION_KINDS).size);
  assert.equal(isNotificationKind('meeting_scheduled'), true);
  assert.equal(isNotificationKind('email_sent'), false);
  assert.deepEqual([notificationGroup('meeting_reminder'), notificationGroup('message_mention'), notificationGroup('cycle_started'), notificationGroup('invite_accepted')],
    ['meetings', 'conversation', 'club', 'club']);
  assert.equal(notificationText({ kind: 'message_mention', payload: { actor_name: 'Ana' } }), 'Ana mencionou você');
  assert.equal(notificationText({ kind: 'meeting_scheduled', payload: { title: 'Encontro de Hades' } }), 'Encontro marcado: Encontro de Hades');
  assert.equal(notificationText({ kind: 'cycle_started', payload: { game_title: 'Celeste' } }), 'Novo ciclo: Celeste');
  assert.equal(notificationText({ kind: 'invite_accepted', payload: {} }), 'Alguém entrou no clube pelo seu convite');
  for (const kind of NOTIFICATION_KINDS) assert.ok(notificationText({ kind, payload: {} }).length > 5, kind);
  assert.equal(unreadCount([{ read_at: null }, { read_at: '2026-11-24T00:00:00Z' }, { read_at: null }]), 2);
});

test('chat grouping: same author within five minutes, replies start a new group', () => {
  const message = (user_id: string, minute: number, parent_id: string | null = null) =>
    ({ user_id, parent_id, created_at: new Date(Date.UTC(2026, 10, 24, 12, minute)).toISOString() });
  const groups = groupThreadMessages([message('a', 0), message('a', 3), message('a', 9), message('b', 10), message('b', 11, 'x'), message('a', 12)]);
  assert.deepEqual(groups.map(g => g.length), [2, 1, 1, 1, 1]);
  assert.deepEqual(groupThreadMessages([]), []);
});
