import assert from 'node:assert/strict';
import test from 'node:test';
import type { DataSupabaseClient } from './supabase';
import { addFavorite, DEFAULT_SHOWCASE, fetchProfileShowcase, removeFavorite, saveFavoriteArrangement, saveProfileShowcase } from './profile-showcase';

type Result = { data?: unknown; error?: unknown };

function fakeSupabase({ rpc, selects = [], update = {} }: { rpc: Result; selects?: Result[]; update?: Result | Result[] }) {
  const calls: unknown[][] = [];
  const queue = [...selects];
  const updates = [update].flat();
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
      return chain(() => (calls.some(call => call[0] === 'update') ? (updates.length > 1 ? updates.shift()! : updates[0]) : queue.shift() ?? {}));
    },
  } as unknown as DataSupabaseClient;
  return { supabase, calls };
}

const row = {
  backdrop_game_ids: ['a', 'b'],
  backdrop_tone: 'ember',
  backdrop_framing: { a: { x: 0.2, y: 0.4, zoom: 1.5 } },
  backdrop_intensity: 60,
  backdrop_cuts: [40, -90],
  favorite_genres: ['horror', 'unknown', 'rpg'],
  profile_theme: 'deluxe',
  profile_themes: true,
};

test('reads the showcase from the public profile, with its games even when they are no longer favorites', async () => {
  const games = [{ id: 'a', title: 'A', image_url: null }];
  const { supabase, calls } = fakeSupabase({ rpc: { data: row }, selects: [{ data: games }] });
  assert.deepEqual(await fetchProfileShowcase(supabase, 'u1'), {
    gameIds: ['a', 'b'],
    games,
    tone: 'ember',
    framing: { a: { x: 0.2, y: 0.4, zoom: 1.5 } },
    intensity: 60,
    cuts: [40, -90],
    genres: ['horror', 'rpg'],
    theme: 'deluxe',
    themesEnabled: true,
    canView: true,
    locked: false,
    requested: false,
  });
  assert.deepEqual(calls, [
    ['rpc', 'public_profile', { target_user: 'u1' }],
    ['from', 'games'],
    ['select', 'id,title,image_url'],
    ['in', 'id', ['a', 'b']],
  ]);
});

test('per-item looks and the whole-cover look reach every viewer as saved', async () => {
  const framing = { '*': { tone: 'original', contrast: 70 }, a: { x: 0.2, y: 0.4, zoom: 1.5, tone: 'red', intensity: 30, light: 0.31 }, b: { contrast: 20 } };
  const viewer = fakeSupabase({ rpc: { data: { ...row, backdrop_framing: framing } }, selects: [{ data: [] }] });
  assert.deepEqual((await fetchProfileShowcase(viewer.supabase, 'someone-else')).framing, framing);
  const owner = fakeSupabase({ rpc: {} });
  await saveProfileShowcase(owner.supabase, 'u1', { ...DEFAULT_SHOWCASE, gameIds: ['a', 'b'], tone: 'light-gray', framing, intensity: null });
  assert.deepEqual(owner.calls.find(call => call[0] === 'update')?.[1], { backdrop_game_ids: ['a', 'b'], backdrop_tone: 'light-gray', backdrop_framing: framing, backdrop_intensity: null, backdrop_cuts: null });
});

test('a cover without chosen games asks for no games', async () => {
  const { supabase, calls } = fakeSupabase({ rpc: { data: { ...row, backdrop_game_ids: null } } });
  assert.deepEqual((await fetchProfileShowcase(supabase, 'u1')).games, []);
  assert.equal(calls.length, 1);
});

test('a locked profile comes without anything to show', async () => {
  const { supabase, calls } = fakeSupabase({ rpc: { data: { ...Object.fromEntries(Object.keys(row).map(key => [key, null])), can_view: false, profile_locked: true, follow_requested: true } } });
  assert.deepEqual(await fetchProfileShowcase(supabase, 'u1'), { ...DEFAULT_SHOWCASE, canView: false, locked: true, requested: true });
  assert.equal(calls.length, 1);
});

test('a failed read throws instead of passing for an empty showcase', async () => {
  const offline = { error: { code: '', message: 'Failed to fetch' } };
  const profile = fakeSupabase({ rpc: offline });
  await assert.rejects(fetchProfileShowcase(profile.supabase, 'u1'), { message: 'Failed to fetch' });
  const games = fakeSupabase({ rpc: { data: row }, selects: [offline] });
  await assert.rejects(fetchProfileShowcase(games.supabase, 'u1'), { message: 'Failed to fetch' });
});

test('saving keeps at most five games, and tells a cover without games from no cover', async () => {
  const { supabase, calls } = fakeSupabase({ rpc: {} });
  await saveProfileShowcase(supabase, 'u1', { ...DEFAULT_SHOWCASE, gameIds: ['1', '2', '3', '4', '5', '6'], tone: null, framing: null, intensity: 40, cuts: [0, -80] });
  await saveProfileShowcase(supabase, 'u1', { ...DEFAULT_SHOWCASE, gameIds: [], tone: 'ember', framing: null, intensity: null });
  const updates = calls.filter(call => call[0] === 'update').map(call => call[1]);
  assert.deepEqual(updates, [
    { backdrop_game_ids: ['1', '2', '3', '4', '5'], backdrop_tone: null, backdrop_framing: null, backdrop_intensity: 40, backdrop_cuts: [0, -80] },
    { backdrop_game_ids: [], backdrop_tone: 'ember', backdrop_framing: null, backdrop_intensity: null, backdrop_cuts: null },
  ]);
  assert.deepEqual(calls.filter(call => call[0] === 'eq'), [['eq', 'id', 'u1'], ['eq', 'id', 'u1']]);
});

test('a save still works while the database has no cuts column', async () => {
  const { supabase, calls } = fakeSupabase({ rpc: {}, update: [{ error: { code: 'PGRST204', message: 'no backdrop_cuts' } }, {}] });
  await saveProfileShowcase(supabase, 'u1', { ...DEFAULT_SHOWCASE, cuts: [10] });
  const updates = calls.filter(call => call[0] === 'update').map(call => Object.keys(call[1] as object).includes('backdrop_cuts'));
  assert.deepEqual(updates, [true, false]);
});

test('a failed save throws the server error', async () => {
  const { supabase } = fakeSupabase({ rpc: {}, update: { error: { code: '42501', message: 'denied' } } });
  await assert.rejects(saveProfileShowcase(supabase, 'u1', DEFAULT_SHOWCASE), { code: '42501' });
});

test('arranging favorites adds the new ones first, then saves the whole order', async () => {
  const { supabase, calls } = fakeSupabase({ rpc: {} });
  await saveFavoriteArrangement(supabase, 'u1', { added: ['c'], shown: ['c', 'a'], hidden: ['b'] });
  await saveFavoriteArrangement(supabase, 'u1', { added: [], shown: ['a'], hidden: [] });
  assert.deepEqual(calls, [
    ['from', 'favorite_games'],
    ['upsert', [{ user_id: 'u1', game_id: 'c' }], { onConflict: 'user_id,game_id', ignoreDuplicates: true }],
    ['rpc', 'arrange_favorite_games', { shown_ids: ['c', 'a'], hidden_ids: ['b'] }],
    ['rpc', 'arrange_favorite_games', { shown_ids: ['a'], hidden_ids: [] }],
  ]);
});

test('arranging favorites deletes the ones taken out of the organiser before saving the order', async () => {
  const { supabase, calls } = fakeSupabase({ rpc: {} });
  await saveFavoriteArrangement(supabase, 'u1', { added: ['d'], removed: ['b', 'c'], shown: ['d', 'a'], hidden: [] });
  assert.deepEqual(calls, [
    ['from', 'favorite_games'],
    ['delete'],
    ['eq', 'user_id', 'u1'],
    ['in', 'game_id', ['b', 'c']],
    ['from', 'favorite_games'],
    ['upsert', [{ user_id: 'u1', game_id: 'd' }], { onConflict: 'user_id,game_id', ignoreDuplicates: true }],
    ['rpc', 'arrange_favorite_games', { shown_ids: ['d', 'a'], hidden_ids: [] }],
  ]);
});

test('a failed removal stops before the order is saved', async () => {
  const { supabase, calls } = fakeSupabase({ rpc: {}, selects: [{ error: { code: '42501', message: 'denied' } }] });
  await assert.rejects(saveFavoriteArrangement(supabase, 'u1', { added: [], removed: ['b'], shown: ['a'], hidden: [] }), { code: '42501' });
  assert.equal(calls.some((call) => call[0] === 'rpc'), false);
});

test('undoing a removal restores the place and the hidden state; a plain favorite never names the new column', async () => {
  const created_at = '2026-11-01T00:00:00+00:00';
  const removed = { position: null, hidden: true, created_at };
  const { supabase, calls } = fakeSupabase({ rpc: {}, selects: [{ data: removed }, {}, {}, { error: { code: '23505' } }, {}] });
  assert.deepEqual(await removeFavorite(supabase, 'u1', 'a'), removed);
  await addFavorite(supabase, 'u1', 'a', removed);
  await addFavorite(supabase, 'u1', 'b');
  await addFavorite(supabase, 'u1', 'c', { position: 2, hidden: false, created_at });
  assert.deepEqual(calls.filter(call => call[0] === 'upsert').map(call => call[1]), [
    { user_id: 'u1', game_id: 'a', created_at, hidden: true },
    { user_id: 'u1', game_id: 'b' },
    { user_id: 'u1', game_id: 'c', created_at, position: 2 },
    { user_id: 'u1', game_id: 'c', created_at },
  ], 'a place taken meanwhile is given up');
});
