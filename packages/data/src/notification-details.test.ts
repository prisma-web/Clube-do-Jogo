import assert from 'node:assert/strict';
import test from 'node:test';
import type { UserNotification } from '@clube-do-jogo/domain';
import { withNotificationDetails } from './notification-details';
import type { DataSupabaseClient } from './supabase';

type Result = { data: unknown[] | null; error: unknown };

function tables(results: Record<string, Result>) {
  const calls: unknown[][] = [];
  const from = (table: string) => {
    const query = {
      select: (columns: string) => (calls.push([table, 'select', columns]), query),
      in: (column: string, values: string[]) => (calls.push([table, 'in', column, values]), query),
      overrideTypes: () => query,
      then: (resolve: (value: Result) => unknown) => Promise.resolve(results[table] ?? { data: [], error: null }).then(resolve),
    };
    return query;
  };
  return { supabase: { from } as unknown as DataSupabaseClient, calls };
}

const notification = (id: string, kind: UserNotification['kind'], payload: UserNotification['payload']): UserNotification => ({
  id, user_id: 'u1', club_id: 'c1', kind, actor_id: null, payload, href: '/c/clube', read_at: null, created_at: '2026-12-13T12:00:00Z',
});

const list = [
  notification('n1', 'meeting_scheduled', { meeting_id: 'm1', title: 'Encontro de Cyberpunk 2077' }),
  notification('n2', 'meeting_changed', { meeting_id: 'm1', title: 'Encontro do próximo jogo', changed: ['game'] }),
  notification('n3', 'message_new', { thread_kind: 'meeting', thread_id: 'm2', title: 'Noite antiga' }),
  notification('n4', 'cycle_started', { cycle_id: 'cy1', game_title: 'Chrono Trigger' }),
];

test('meeting notifications read the current label in one batched query beside the images', async () => {
  const { supabase, calls } = tables({ club_meetings: { data: [{ id: 'm1', label: 'Encontro de Chrono Trigger' }], error: null } });
  const entries = await withNotificationDetails(supabase, list);
  assert.deepEqual(entries.map(entry => entry.payload.title ?? entry.payload.game_title), [
    'Encontro de Chrono Trigger', 'Encontro de Chrono Trigger', 'Noite antiga', 'Chrono Trigger',
  ]);
  assert.deepEqual(calls.filter(call => call[0] === 'club_meetings'), [
    ['club_meetings', 'select', 'id,label:meeting_label'],
    ['club_meetings', 'in', 'id', ['m1', 'm2']],
  ]);
});

test('a failed label read keeps the snapshot titles', async () => {
  const { supabase } = tables({ club_meetings: { data: null, error: { message: 'column does not exist' } } });
  const entries = await withNotificationDetails(supabase, list);
  assert.deepEqual(entries.map(entry => entry.payload.title), ['Encontro de Cyberpunk 2077', 'Encontro do próximo jogo', 'Noite antiga', undefined]);
});

test('no meeting notifications, no label query', async () => {
  const { supabase, calls } = tables({});
  await withNotificationDetails(supabase, [list[3]]);
  assert.equal(calls.some(call => call[0] === 'club_meetings'), false);
});
