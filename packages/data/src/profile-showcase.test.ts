import assert from 'node:assert/strict';
import test from 'node:test';
import type { DataSupabaseClient } from './supabase';
import { DEFAULT_SHOWCASE, fetchProfileShowcase, saveProfileShowcase } from './profile-showcase';

type Result = { data?: unknown; error?: unknown };

function fakeSupabase({ rpc, selects = [], update = {} }: { rpc: Result; selects?: Result[]; update?: Result }) {
  const calls: unknown[][] = [];
  const queue = [...selects];
  const chain = (outcome: () => Result) => {
    const query: unknown = new Proxy({}, {
      get(_target, prop) {
        if (prop === 'then') {
          return (resolve: (value: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...outcome() }).then(resolve);
        }
        return (...args: unknown[]) => {
          calls.push([String(prop), ...args]);
          return query;
        };
      },
    });
    return query;
  };
  const supabase = {
    rpc: (name: string, args: unknown) => {
      calls.push(['rpc', name, args]);
      return Promise.resolve({ data: null, error: null, ...rpc });
    },
    from: (table: string) => {
      calls.push(['from', table]);
      return chain(() => (calls.some(call => call[0] === 'update') ? update : queue.shift() ?? {}));
    },
  } as unknown as DataSupabaseClient;
  return { supabase, calls };
}

const row = {
  backdrop_game_ids: ['a', 'b'],
  backdrop_tone: 'ember',
  backdrop_framing: { a: { x: 0.2, y: 0.4, zoom: 1.5 } },
  backdrop_intensity: 60,
};

test('reads the showcase from the public profile', async () => {
  const { supabase, calls } = fakeSupabase({ rpc: { data: row } });
  assert.deepEqual(await fetchProfileShowcase(supabase, 'u1'), {
    gameIds: ['a', 'b'],
    tone: 'ember',
    framing: { a: { x: 0.2, y: 0.4, zoom: 1.5 } },
    intensity: 60,
  });
  assert.deepEqual(calls, [['rpc', 'public_profile', { target_user: 'u1' }]]);
});

test('falls back to the profile row, then to the columns before intensity existed', async () => {
  const { supabase, calls } = fakeSupabase({
    rpc: { error: { message: 'missing' } },
    selects: [{ error: { message: 'column backdrop_intensity does not exist' } }, { data: { ...row, backdrop_intensity: undefined, backdrop_game_ids: [] } }],
  });
  const showcase = await fetchProfileShowcase(supabase, 'u1');
  assert.equal(showcase.gameIds, null, 'an empty list means no chosen games');
  assert.equal(showcase.intensity, null);
  assert.equal(showcase.tone, 'ember');
  const selects = calls.filter(call => call[0] === 'select').map(call => call[1]);
  assert.deepEqual(selects, ['backdrop_game_ids,backdrop_tone,backdrop_framing,backdrop_intensity', 'backdrop_game_ids,backdrop_tone,backdrop_framing']);
});

test('an unreadable profile shows the default showcase', async () => {
  const { supabase } = fakeSupabase({ rpc: { error: { message: 'x' } }, selects: [{ error: { message: 'x' } }, { error: { message: 'x' } }] });
  assert.deepEqual(await fetchProfileShowcase(supabase, 'u1'), DEFAULT_SHOWCASE);
});

test('saving keeps at most five games and clears an empty choice', async () => {
  const { supabase, calls } = fakeSupabase({ rpc: {} });
  await saveProfileShowcase(supabase, 'u1', { gameIds: ['1', '2', '3', '4', '5', '6'], tone: null, framing: null, intensity: 40 });
  await saveProfileShowcase(supabase, 'u1', { gameIds: [], tone: 'ember', framing: null, intensity: null });
  const updates = calls.filter(call => call[0] === 'update').map(call => call[1]);
  assert.deepEqual(updates, [
    { backdrop_game_ids: ['1', '2', '3', '4', '5'], backdrop_tone: null, backdrop_framing: null, backdrop_intensity: 40 },
    { backdrop_game_ids: null, backdrop_tone: 'ember', backdrop_framing: null, backdrop_intensity: null },
  ]);
  assert.deepEqual(calls.filter(call => call[0] === 'eq'), [['eq', 'id', 'u1'], ['eq', 'id', 'u1']]);
});

test('a failed save throws the server error', async () => {
  const { supabase } = fakeSupabase({ rpc: {}, update: { error: { code: '42501', message: 'denied' } } });
  await assert.rejects(saveProfileShowcase(supabase, 'u1', DEFAULT_SHOWCASE), { code: '42501' });
});
