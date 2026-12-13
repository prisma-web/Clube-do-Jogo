import assert from 'node:assert/strict';
import test from 'node:test';
import {
  groupNotificationsByDay, groupThreadMessages, isNotificationKind, notificationDestination, notificationTime, isThreadNotificationLevel, messageNotificationKind, notificationCard, notificationGroup, notificationText,
  NOTIFICATION_KINDS, notificationMeetingId, THREAD_NOTIFICATION_LEVELS, unreadCount, withCurrentMeetingLabels,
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
  assert.deepEqual([notificationGroup('meeting_reminder'), notificationGroup('message_mention'), notificationGroup('cycle_started'), notificationGroup('invite_accepted'), notificationGroup('follow_request')],
    ['meetings', 'conversation', 'club', 'club', 'people']);
  assert.equal(notificationText({ kind: 'message_mention', payload: { actor_name: 'Ana' } }), 'Ana mencionou você');
  assert.equal(notificationText({ kind: 'meeting_scheduled', payload: { title: 'Encontro de Hades' } }), 'Encontro marcado: Encontro de Hades');
  assert.equal(notificationText({ kind: 'cycle_started', payload: { game_title: 'Celeste' } }), 'Novo jogo do ciclo: Celeste');
  assert.equal(notificationText({ kind: 'invite_accepted', payload: {} }), 'Alguém entrou no clube');
  assert.equal(notificationText({ kind: 'follow_request', payload: { actor_name: 'Ana Lima' } }), 'Ana quer seguir você');
  assert.equal(notificationText({ kind: 'follow_accepted', payload: { actor_name: 'Ana Lima' } }), 'Ana aceitou seu pedido');
  assert.equal(notificationText({ kind: 'votes_revealed', payload: { actor_name: 'Ana Lima', club_name: 'Indie' } }), 'Votos revelados');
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
  const changed = (...fields: Array<'time' | 'place' | 'mode' | 'game'>) => notificationCard({ kind: 'meeting_changed', payload: { changed: fields } }).title;
  assert.deepEqual([changed('time'), changed('place'), changed('time', 'place'), changed()], ['Nova data', 'Novo local', 'Encontro alterado', 'Encontro alterado']);
  assert.equal(notificationCard({ kind: 'meeting_changed', payload: { changed: ['game'], status: 'scheduled' } }).title, 'Encontro confirmado');
  assert.equal(notificationText({ kind: 'meeting_changed', payload: { changed: ['game'], status: 'planning', title: 'Encontro de Chrono Trigger' } }), 'Jogo definido: Encontro de Chrono Trigger');
  assert.equal(changed('game'), 'Jogo definido');
  assert.equal(changed('game', 'time'), 'Encontro alterado');
  assert.deepEqual(notificationCard({ kind: 'message_reply', payload: { actor_name: 'Bruno Teixeira', title: 'Encontro de Hades', preview: 'Eu levo' } }), {
    title: 'Bruno respondeu você', subject: 'Encontro de Hades', quote: 'Eu levo', startsAt: null, place: null,
  });
  assert.equal(notificationCard({ kind: 'cycle_started', payload: { game_title: 'Celeste' } }).subject, 'Celeste');
});

test('chat grouping: consecutive messages of one person on the same day stay together', () => {
  const message = (user_id: string, day: number, hour: number) =>
    ({ user_id, created_at: new Date(2026, 10, day, hour).toISOString() });
  const groups = groupThreadMessages([message('a', 24, 8), message('a', 24, 20), message('a', 25, 9), message('b', 25, 9), message('b', 25, 22), message('a', 25, 23)]);
  assert.deepEqual(groups.map(g => g.length), [2, 1, 2, 1]);
  assert.deepEqual(groupThreadMessages([]), []);
});

test('notifications group by local day, newest first, with today flagged', () => {
  const now = new Date(2026, 11, 10, 15, 0);
  const at = (day: number, hour: number) => ({ id: `${day}-${hour}`, created_at: new Date(2026, 11, day, hour).toISOString() });
  const groups = groupNotificationsByDay([at(10, 14), at(10, 9), at(9, 22), at(2, 8)], now);
  assert.deepEqual(groups.map(group => [group.heading, group.today, group.items.map(item => item.id)]), [
    ['Hoje', true, ['10-14', '10-9']],
    ['Ontem', false, ['9-22']],
    ['2 de dezembro', false, ['2-8']],
  ]);
});

test('notification time is relative today and a clock on older days', () => {
  const now = new Date(2026, 11, 10, 15, 0);
  assert.equal(notificationTime(new Date(2026, 11, 10, 14, 30).toISOString(), true, now), 'há 30 min');
  assert.equal(notificationTime(new Date(2026, 11, 9, 8, 5).toISOString(), false, now), '08:05');
});

test('notification destination keeps safe paths and opens meeting threads in the conversation', () => {
  const base = { kind: 'cycle_started' as const, payload: { club_slug: 'turma' }, href: '' };
  assert.equal(notificationDestination(base), '/c/turma');
  assert.equal(notificationDestination({ ...base, href: '//evil.example' }), '/c/turma');
  assert.equal(notificationDestination({ ...base, payload: {} }), '/inicio');
  assert.equal(notificationDestination({ ...base, href: '/c/turma/ciclos/2026-12' }), '/c/turma/ciclos/2026-12');
  const meeting = { kind: 'message_reply' as const, payload: { thread_kind: 'meeting' as const }, href: '/c/turma/encontros/1' };
  assert.equal(notificationDestination(meeting), '/c/turma/encontros/1?aba=conversa');
  assert.equal(notificationDestination({ ...meeting, href: '/c/turma/encontros/1?x=1' }), '/c/turma/encontros/1?x=1');
});

test('meeting notifications show the current meeting label; the snapshot stays when the meeting is gone', () => {
  const scheduled = { kind: 'meeting_scheduled' as const, payload: { meeting_id: 'm1', title: 'Encontro de Cyberpunk 2077' } };
  const message = { kind: 'message_new' as const, payload: { thread_kind: 'meeting' as const, thread_id: 'm1', title: 'Encontro de Cyberpunk 2077' } };
  const cycleMessage = { kind: 'message_new' as const, payload: { thread_kind: 'cycle' as const, thread_id: 'c1', title: 'Chrono Trigger' } };
  const gone = { kind: 'meeting_cancelled' as const, payload: { meeting_id: 'm2', title: 'Noite antiga' } };
  const cycle = { kind: 'cycle_started' as const, payload: { cycle_id: 'c1', game_title: 'Chrono Trigger' } };
  assert.deepEqual([scheduled, message, cycleMessage, gone, cycle].map(notificationMeetingId), ['m1', 'm1', null, 'm2', null]);
  const labels = new Map([['m1', 'Encontro de Chrono Trigger'], ['c1', 'not a meeting']]);
  const [fresh, freshMessage, sameCycleMessage, stale, sameCycle] = withCurrentMeetingLabels([scheduled, message, cycleMessage, gone, cycle], labels);
  assert.equal(notificationText(fresh), 'Encontro marcado: Encontro de Chrono Trigger');
  assert.equal(freshMessage.payload.title, 'Encontro de Chrono Trigger');
  assert.equal(sameCycleMessage, cycleMessage);
  assert.equal(stale, gone);
  assert.equal(sameCycle, cycle);
  assert.equal(scheduled.payload.title, 'Encontro de Cyberpunk 2077', 'the input is not mutated');
});
