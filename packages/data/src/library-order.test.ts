import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_LIBRARY_ORDER, fetchLibraryOrder, isOrderAbsent, placeShelfGames, saveListSort, saveShelfSort } from './library-order';
import type { DataSupabaseClient } from './supabase';

type Answer = { data?: unknown; error?: { code: string; message?: string } | null };

function fake(answers: Record<string, Answer[]>) {
  const calls: unknown[][] = [];
  const query = (name: string): unknown => new Proxy({}, {
    get: (_target, method) => method === 'then'
      ? (resolve: (value: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...answers[name]?.shift() }).then(resolve)
      : (...args: unknown[]) => {
        calls.push([name, method, ...args]);
        return query(name);
      },
  });
  const supabase = { from: query, rpc: (name: string, args: unknown) => (calls.push([name, args]), query(name)) };
  return { supabase: supabase as unknown as DataSupabaseClient, calls };
}

test('the library order reads the member choices and groups the places by shelf', async () => {
  const { supabase, calls } = fake({
    shelf_sorts: [{ data: [{ shelf: 'want', sort: 'title' }] }],
    list_sorts: [{ data: [{ list_id: 'l1', sort: 'recent' }] }],
    shelf_positions: [{ data: [
      { shelf: 'want', game_id: 'g1', position: 1, placed_at: 't1' },
      { shelf: 'playing', game_id: 'g2', position: 0.5, placed_at: 't2' },
      { shelf: 'want', game_id: 'g3', position: 2, placed_at: 't3' },
    ] }],
  });
  assert.deepEqual(await fetchLibraryOrder(supabase, 'u'), {
    shelves: { want: 'title' },
    lists: { l1: 'recent' },
    placements: {
      want: [{ game_id: 'g1', position: 1, placed_at: 't1' }, { game_id: 'g3', position: 2, placed_at: 't3' }],
      playing: [{ game_id: 'g2', position: 0.5, placed_at: 't2' }],
    },
  });
  for (const table of ['shelf_sorts', 'list_sorts', 'shelf_positions']) assert.ok(calls.some((call) => call[0] === table && call[1] === 'eq' && call[2] === 'user_id' && call[3] === 'u'), table);
});

test('before the migration lands the order is empty instead of an error; other errors are thrown', async () => {
  const absent = fake({ shelf_positions: [{ error: { code: 'PGRST205' } }] });
  assert.deepEqual(await fetchLibraryOrder(absent.supabase, 'u'), EMPTY_LIBRARY_ORDER);
  const error = { code: '500' };
  await assert.rejects(fetchLibraryOrder(fake({ shelf_sorts: [{ error }] }).supabase, 'u'), (thrown) => thrown === error);
  assert.equal(isOrderAbsent({ code: '42P01' }), true);
  assert.equal(isOrderAbsent({ code: 'PGRST202' }), true);
  assert.equal(isOrderAbsent({ code: '42501' }), false);
  assert.equal(isOrderAbsent(null), false);
});

test('sort choices and places go through their rpcs with parallel arrays', async () => {
  const { supabase, calls } = fake({ place_shelf_games: [{ data: [{ game_id: 'g1', position: 1.5, placed_at: 't' }] }] });
  await saveShelfSort(supabase, 'want', 'free');
  await saveListSort(supabase, 'l1', 'title');
  const placed = await placeShelfGames(supabase, 'want', [{ game_id: 'g2', position: 0 }, { game_id: 'g1', position: 1.5 }]);
  assert.deepEqual(calls, [
    ['set_shelf_sort', { target_shelf: 'want', chosen: 'free' }],
    ['set_list_sort', { target_list: 'l1', chosen: 'title' }],
    ['place_shelf_games', { target_shelf: 'want', game_ids: ['g2', 'g1'], positions: [0, 1.5] }],
  ]);
  assert.deepEqual(placed, [{ game_id: 'g1', position: 1.5, placed_at: 't' }]);
  const error = { code: 'P0001', message: 'rate_limited' };
  await assert.rejects(saveShelfSort(fake({ set_shelf_sort: [{ error }] }).supabase, 'want', 'free'), (thrown) => thrown === error);
});
