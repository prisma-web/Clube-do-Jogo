import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isRealtimeTarget,
  matchesChangeBinding,
  parseRealtimeFrame,
  realtimeEventTarget,
  realtimeTableScope,
  REALTIME_EVENT_KEYS,
  REALTIME_TABLE_SCOPES,
  sanitizeRealtimeEvent,
  type RealtimeChangeEvent,
} from './realtime';

const CLUB = '33333333-3333-4333-8333-333333333333';

function event(eventType: RealtimeChangeEvent['eventType'], next: Record<string, unknown>, old: Record<string, unknown> = {}): RealtimeChangeEvent {
  return { table: 'club_meetings', eventType, new: next, old, commit_timestamp: '2026-12-13T12:00:00Z' };
}

test('routes the twelve realtime tables to user, club and goty Durable Objects', () => {
  assert.equal(Object.keys(REALTIME_TABLE_SCOPES).length, 12);
  assert.equal(realtimeTableScope('user_notifications'), 'user');
  assert.equal(realtimeTableScope('club_message_reactions'), 'club');
  assert.equal(realtimeTableScope('goty_categories'), 'goty');
  assert.equal(realtimeTableScope('profiles'), null);
  assert.equal(realtimeTableScope('constructor'), null);
});

test('accepts UUID user and club targets and goty editions from 2020 to 2100', () => {
  assert.equal(isRealtimeTarget('club', CLUB), true);
  assert.equal(isRealtimeTarget('club', `${CLUB}&x`), false);
  assert.equal(isRealtimeTarget('user', '2026'), false);
  assert.equal(isRealtimeTarget('goty', '2020'), true);
  assert.equal(isRealtimeTarget('goty', '2101'), false);
  assert.equal(isRealtimeTarget('goty', '02026'), false);
});

test('matches a binding by table, event and an eq filter against new, old or both', () => {
  const binding = { event: '*' as const, table: 'club_meetings', filter: `club_id=eq.${CLUB}` };
  assert.equal(matchesChangeBinding(binding, event('INSERT', { club_id: CLUB })), true);
  assert.equal(matchesChangeBinding(binding, event('INSERT', {}, { club_id: CLUB })), false);
  assert.equal(matchesChangeBinding(binding, event('DELETE', {}, { club_id: CLUB })), true);
  assert.equal(matchesChangeBinding(binding, event('DELETE', { club_id: CLUB })), false);
  assert.equal(matchesChangeBinding(binding, event('UPDATE', { club_id: 'other' }, { club_id: CLUB })), true);
  assert.equal(matchesChangeBinding({ ...binding, event: 'INSERT' }, event('UPDATE', { club_id: CLUB })), false);
  assert.equal(matchesChangeBinding({ ...binding, table: 'club_cycles' }, event('INSERT', { club_id: CLUB })), false);
  assert.equal(matchesChangeBinding({ event: 'UPDATE', table: 'club_meetings', filter: 'edition_year=eq.2026' }, event('UPDATE', { edition_year: 2026 })), true);
  assert.equal(matchesChangeBinding({ ...binding, filter: 'club_id=in.(a,b)' }, event('INSERT', { club_id: 'a' })), false);
  assert.equal(matchesChangeBinding({ event: '*', table: 'club_meetings' }, event('INSERT', {})), true);
});

test('reads the routing target of an event from the row its type carries', () => {
  assert.equal(realtimeEventTarget('club', event('INSERT', { club_id: CLUB.toUpperCase() })), CLUB);
  assert.equal(realtimeEventTarget('club', event('DELETE', {}, { club_id: CLUB })), CLUB);
  assert.equal(realtimeEventTarget('goty', event('UPDATE', { edition_year: 2026 })), '2026');
  assert.equal(realtimeEventTarget('user', event('INSERT', {})), null);
});

test('parses only well-formed server frames', () => {
  const change = { type: 'change', event: { table: 'club_cycles', eventType: 'UPDATE', new: { club_id: CLUB }, old: {}, commit_timestamp: 'now' } };
  assert.equal(parseRealtimeFrame(JSON.stringify(change))?.type, 'change');
  assert.deepEqual(parseRealtimeFrame(JSON.stringify({ type: 'connected', scope: 'club', target: CLUB })), { type: 'connected', scope: 'club', target: CLUB });
  for (const raw of ['pong', '[]', '{}', JSON.stringify({ ...change, event: { ...change.event, table: 'profiles' } }), JSON.stringify({ ...change, event: { ...change.event, eventType: 'TRUNCATE' } }), JSON.stringify({ ...change, event: { ...change.event, new: [] } })]) {
    assert.equal(parseRealtimeFrame(raw), null, raw);
  }
});

test('a frame may carry the message beside the event, and one that is not a row is ignored', () => {
  const change = { type: 'change', id: 'f1', event: event('INSERT', { club_id: CLUB }) };
  assert.deepEqual(parseRealtimeFrame(JSON.stringify({ ...change, message: { id: 'm1', body: 'oi' } })), { ...change, message: { id: 'm1', body: 'oi' } });
  for (const message of [undefined, null, 'oi', ['oi'], 3]) assert.deepEqual(parseRealtimeFrame(JSON.stringify({ ...change, message })), change, String(message));
});

test('strips every realtime event down to the structural keys a client needs to refetch under its own RLS', () => {
  assert.deepEqual(Object.keys(REALTIME_EVENT_KEYS).sort(), Object.keys(REALTIME_TABLE_SCOPES).sort());
  const content = { body: 'segredo', spoiler_hint: 'final', mentioned_user_ids: [CLUB], user_id: CLUB, emoji: '🔥', reaction: '🔥', payload: { a: 1 } };
  for (const table of ['club_comments', 'club_messages', 'comment_reactions', 'club_message_reactions']) {
    const raw: RealtimeChangeEvent = { table, eventType: 'INSERT', new: { id: 'm1', club_id: CLUB, cycle_id: 'c1', thread_id: 't1', comment_id: 'm0', message_id: 'm0', ...content }, old: { ...content }, commit_timestamp: 'now' };
    const clean = sanitizeRealtimeEvent(raw);
    assert.ok(clean, table);
    for (const row of [clean.new, clean.old]) {
      for (const key of Object.keys(content)) assert.equal(Object.hasOwn(row, key), false, `${table}.${key}`);
    }
    assert.deepEqual(Object.keys(clean.new).sort(), [...REALTIME_EVENT_KEYS[table as keyof typeof REALTIME_EVENT_KEYS]].sort());
  }
  assert.deepEqual(sanitizeRealtimeEvent({ table: 'club_messages', eventType: 'INSERT', new: { id: 'm1', club_id: CLUB, thread_id: 't1', body: 'x' }, old: {}, commit_timestamp: 'now' })?.new, { id: 'm1', club_id: CLUB, thread_id: 't1' });
  assert.deepEqual(sanitizeRealtimeEvent({ table: 'club_memberships', eventType: 'UPDATE', new: { club_id: CLUB, user_id: 'u', role: 'admin', status: 'active' }, old: {}, commit_timestamp: 'now' })?.new, { club_id: CLUB, user_id: 'u' });
  assert.deepEqual(sanitizeRealtimeEvent({ table: 'goty_categories', eventType: 'UPDATE', new: { id: 'tga2026:goty', edition_year: 2026, winner_nominee_id: 'x' }, old: {}, commit_timestamp: 'now' })?.new, { id: 'tga2026:goty', edition_year: 2026 });
  assert.equal(sanitizeRealtimeEvent({ table: 'profiles', eventType: 'INSERT', new: {}, old: {}, commit_timestamp: 'now' }), null);
});
