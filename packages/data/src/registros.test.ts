import assert from 'node:assert/strict';
import test from 'node:test';
import type { RegistroChange } from '@clube-do-jogo/domain';
import { DataError } from './errors';
import { fetchFollowedRegistros, fetchRatingScale, removeRegistro, saveRegistro, saveWant } from './registros';
import type { DataSupabaseClient } from './supabase';

type Answer = { data?: unknown; error?: { code: string; message?: string; hint?: string } };
const target = { userId: 'u', gameId: 'g' };

function fake(rpc: Answer, answers: Record<string, Answer[]> = {}) {
  const calls: unknown[][] = [];
  const query = (table: string): unknown => new Proxy({}, {
    get: (_target, method) => method === 'then'
      ? (resolve: (value: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...answers[table]?.shift() }).then(resolve)
      : (...args: unknown[]) => {
        if (['update', 'insert', 'upsert', 'delete'].includes(String(method))) calls.push([table, method, ...args]);
        return query(table);
      },
  });
  const supabase = {
    rpc: async (name: string, args: unknown) => {
      calls.push([name, args]);
      return { data: null, error: null, ...rpc };
    },
    from: query,
  };
  return { supabase: supabase as unknown as DataSupabaseClient, calls };
}

test('saving sends the change with the status the person saw, and returns the game as it is now', async () => {
  const undo = { game_id: 'g' };
  const log = { id: 'a', status_after: 'paused', played_on: '2026-12-01', created_at: '' };
  const { supabase, calls } = fake({ data: { status: 'paused', logs: [log], undo } });
  const change: RegistroChange = { id: 'a', status_after: 'paused' };
  assert.deepEqual(await saveRegistro(supabase, target, change, 'playing'), { status: 'paused', registros: [log], undo });
  assert.deepEqual(calls, [['save_registro', { target_game: 'g', registro: change, expected_status: 'playing' }]]);
});

test('a change made elsewhere is explained in the words of the server', async () => {
  const { supabase } = fake({ error: { code: 'P0001', message: 'registro_changed', hint: 'Este jogo mudou em outro lugar.' } });
  await assert.rejects(saveRegistro(supabase, target, { id: 'a' }), (error: DataError) => error.code === 'registro_changed' && error.message === 'Este jogo mudou em outro lugar.');
});

test('before the database knows registros, the old tables are written', async () => {
  const missing = { error: { code: 'PGRST202' } };
  const after = { game_statuses: [{}, { data: { status: 'playing' } }], game_logs: [{ data: [] }] };
  const instant = fake(missing, after);
  assert.deepEqual(await saveRegistro(instant.supabase, target, { id: 'a', status_after: 'playing', started_on: '2026-12-04' }), { status: 'playing', registros: [], undo: null });
  assert.deepEqual(instant.calls[1], ['game_statuses', 'upsert', { user_id: 'u', game_id: 'g', status: 'playing' }, { onConflict: 'user_id,game_id' }]);

  const form = fake(missing, { game_logs: [{ data: [] }, {}, { data: [] }] });
  await saveRegistro(form.supabase, target, { id: 'a', status_after: 'finished', ended_precision: null, rating: 8, visibility: 'public' });
  const [, , [table, method, row]] = form.calls;
  assert.deepEqual([table, method], ['game_logs', 'insert']);
  assert.deepEqual(JSON.parse(JSON.stringify(row)), { id: 'a', user_id: 'u', game_id: 'g', status_after: 'finished', played_on: '1900-01-01', rating: 8, visibility: 'public' });

  const removal = fake(missing, { game_logs: [{}, { data: [] }] });
  assert.equal((await removeRegistro(removal.supabase, target, 'a')).undo, null);
  assert.deepEqual(removal.calls[1], ['game_logs', 'delete']);
});

test('"Quero jogar" never replaces a game already played', async () => {
  const { supabase, calls } = fake({});
  await saveWant(supabase, target, true);
  assert.deepEqual(calls[0][3], { onConflict: 'user_id,game_id', ignoreDuplicates: true });
});

test('ratings are in stars unless the person chose otherwise', async () => {
  for (const [row, scale] of [[null, 5], [{}, 5], [{ rating_scale: 10 }, 10]] as const)
    assert.equal(await fetchRatingScale(fake({}, { account_preferences: [{ data: row }] }).supabase, 'u'), scale);
});

test('a game shows the latest registro of each person the reader follows', async () => {
  const log = (id: string, user_id: string) => ({ id, user_id, status_after: 'finished', played_on: '2026-12-01', rating: 8, review: null, spoiler: false, created_at: '' });
  const { supabase } = fake({ data: ['ana', 'bia'] }, {
    game_logs: [{ data: [log('2', 'bia'), log('1', 'bia'), log('3', 'ana')] }],
    profiles: [{ data: [{ id: 'ana', name: 'Ana', avatar_url: null, avatar_crop: null }, { id: 'bia', name: null, avatar_url: null, avatar_crop: null }] }],
  });
  assert.deepEqual((await fetchFollowedRegistros(supabase, 'g')).map(({ user, registro }) => [user.name, registro.id]), [['Membro', '2'], ['Ana', '3']]);
  assert.deepEqual(await fetchFollowedRegistros(fake({ data: [] }).supabase, 'g'), []);
});
