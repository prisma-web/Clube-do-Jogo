import assert from 'node:assert/strict';
import test from 'node:test';
import { notificationCard } from './notification-card';
import { NOTIFICATION_KINDS, type NotificationKind, type NotificationPayload } from './notifications';

const card = (kind: NotificationKind, payload: NotificationPayload = {}, actor_id: string | null = null) => notificationCard({ kind, payload, actor_id });

test('a meeting shows its date, time and place as separate pieces, in the club time zone', () => {
  const result = card('meeting_scheduled', { title: 'Encontro de Hades', starts_at: '2026-12-13T00:30:00Z', location_name: 'Café Central', club_name: 'Neon' });
  assert.equal(result.title, 'Encontro marcado');
  assert.equal(result.subject, 'Encontro de Hades');
  assert.deepEqual(result.lead, { kind: 'date', cancelled: false, date: { day: '12', month: 'dez', weekday: 'sábado', time: '21:30' } });
  assert.deepEqual(result.facts, [
    { kind: 'time', text: 'sábado, 21:30', previous: null },
    { kind: 'place', text: 'Café Central', previous: null },
  ]);
  assert.equal(result.club, 'Neon');
});

test('a changed meeting carries only what changed as the previous value', () => {
  const payload: NotificationPayload = {
    starts_at: '2026-12-12T22:00:00Z', previous_starts_at: '2026-12-11T22:00:00Z', location_name: 'Casa da Ana', previous_location_name: 'Bar', changed: ['time'],
  };
  assert.deepEqual(card('meeting_changed', payload).facts.map(fact => fact.previous), ['11 dez, 19:00', null]);
  assert.deepEqual(card('meeting_changed', { ...payload, changed: ['place'] }).facts.map(fact => fact.previous), [null, 'Bar']);
});

test('a cancelled meeting shows the reason instead of time and place', () => {
  const result = card('meeting_cancelled', { starts_at: '2026-12-12T22:00:00Z', location_name: 'Bar', reason: 'Chuva' });
  assert.deepEqual(result.facts, []);
  assert.equal(result.quote, 'Chuva');
  assert.equal(result.lead.kind === 'date' && result.lead.cancelled, true);
});

test('messages lead with the person, a new cycle with the game', () => {
  assert.deepEqual(card('message_mention', { actor_name: 'Ana', preview: 'Olha isso' }, 'u1'), {
    lead: { kind: 'person', userId: 'u1', name: 'Ana' }, title: 'Ana mencionou você', subject: null, quote: 'Olha isso', facts: [], club: null,
  });
  assert.deepEqual(card('cycle_started', { game_id: 'g1', game_title: 'Celeste' }).lead, { kind: 'game', gameId: 'g1' });
});

test('every kind has a short title, also with an empty or broken payload', () => {
  for (const kind of NOTIFICATION_KINDS) {
    const title = card(kind, { starts_at: 'nunca' }).title;
    assert.ok(title.length > 5 && title.length <= 28, `${kind}: ${title}`);
  }
  assert.equal(card('email_sent' as NotificationKind).title, 'Novidade no clube');
});
