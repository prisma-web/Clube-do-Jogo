import assert from 'node:assert/strict';
import test from 'node:test';
import {
  groupThreadMessages, isNotificationKind, isThreadNotificationLevel, messageNotificationKind, notificationCard, notificationGroup, notificationText,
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
  assert.equal(notificationText({ kind: 'cycle_started', payload: { game_title: 'Celeste' } }), 'Novo jogo do ciclo: Celeste');
  assert.equal(notificationText({ kind: 'invite_accepted', payload: {} }), 'Alguém entrou no clube');
  for (const kind of NOTIFICATION_KINDS) assert.ok(notificationText({ kind, payload: {} }).length > 5, kind);
  assert.equal(unreadCount([{ read_at: null }, { read_at: '2026-11-24T00:00:00Z' }, { read_at: null }]), 2);
});

test('each notification type keeps its own pieces apart', () => {
  const meeting = { title: 'Encontro de Hades', starts_at: '2026-12-10T22:30:00Z', location_name: 'Café Passeio', mode: 'in_person', reason: 'Chuva' };
  assert.deepEqual(notificationCard({ kind: 'meeting_scheduled', payload: meeting }), {
    title: 'Encontro marcado', subject: 'Encontro de Hades', quote: null, startsAt: '2026-12-10T22:30:00Z', place: 'Café Passeio',
  });
  assert.equal(notificationCard({ kind: 'meeting_created', payload: { mode: 'online', location_name: null } }).place, 'Online');
  assert.deepEqual(notificationCard({ kind: 'meeting_cancelled', payload: meeting }), {
    title: 'Encontro cancelado', subject: 'Encontro de Hades', quote: 'Chuva', startsAt: null, place: null,
  });
  const changed = (...fields: Array<'time' | 'place' | 'mode'>) => notificationCard({ kind: 'meeting_changed', payload: { changed: fields } }).title;
  assert.deepEqual([changed('time'), changed('place'), changed('time', 'place'), changed()], ['Nova data', 'Novo local', 'Encontro alterado', 'Encontro alterado']);
  assert.deepEqual(notificationCard({ kind: 'message_reply', payload: { actor_name: 'Bruno Teixeira', title: 'Encontro de Hades', preview: 'Eu levo' } }), {
    title: 'Bruno respondeu você', subject: 'Encontro de Hades', quote: 'Eu levo', startsAt: null, place: null,
  });
  assert.equal(notificationCard({ kind: 'cycle_started', payload: { game_title: 'Celeste' } }).subject, 'Celeste');
});

test('chat grouping: same author within five minutes, replies start a new group', () => {
  const message = (user_id: string, minute: number, parent_id: string | null = null) =>
    ({ user_id, parent_id, created_at: new Date(Date.UTC(2026, 10, 24, 12, minute)).toISOString() });
  const groups = groupThreadMessages([message('a', 0), message('a', 3), message('a', 9), message('b', 10), message('b', 11, 'x'), message('a', 12)]);
  assert.deepEqual(groups.map(g => g.length), [2, 1, 1, 1, 1]);
  assert.deepEqual(groupThreadMessages([]), []);
});
