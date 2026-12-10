import assert from 'node:assert/strict';
import test from 'node:test';
import { TRENDING } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from './supabase';
import { createDataClient, readTrendingSignals, saveTrendingGames } from './index';

function client(data: unknown, error: unknown = null) {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  const supabase = {
    rpc: async (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args: JSON.parse(JSON.stringify(args ?? {})) });
      return { data, error };
    },
  } as unknown as DataSupabaseClient;
  return { calls, explore: createDataClient({ supabase }).explore };
}

test('list filters become the names the catalog writes', async () => {
  const { calls, explore } = client({ items: [], has_more: true });
  assert.deepEqual(await explore.searchLists({ search: 'rpg', genre: 12, platform: 130, yearFrom: 1990, yearTo: 1999, sort: 'size', offset: 24, limit: 12 }), { items: [], hasMore: true });
  assert.deepEqual(calls, [{
    name: 'search_lists',
    args: {
      search: 'rpg', genre_patterns: ['%role-playing%', '%rpg%'], platform_patterns: ['Nintendo Switch'],
      year_from: 1990, year_to: 1999, sort: 'size', page_offset: 24, page_size: 12,
    },
  }]);
});

test('browsing sends no filter, an unknown filter matches nothing', async () => {
  const { calls, explore } = client({ items: [], has_more: false });
  await explore.searchLists();
  await explore.searchPeople({ sort: 'suggested' });
  await explore.searchLists({ genre: 999, platform: 999 });
  assert.deepEqual(calls.map(({ args }) => args), [{}, { sort: 'suggested' }, { genre_patterns: [], platform_patterns: [] }]);
});

test('a server error reaches the screen as a readable message', async () => {
  const { explore } = client(null, { code: 'XX000', message: 'boom' });
  await assert.rejects(explore.readFriends(), /Não foi possível carregar o que seus amigos jogam\./);
});

function rpcStub(data: unknown, error: unknown = null) {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  const supabase = {
    rpc: async (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data, error };
    },
  } as unknown as DataSupabaseClient;
  return { calls, supabase };
}

test('the daily job reads the aggregate with the window and half-life of the domain, and numeric scores become numbers', async () => {
  const { calls, supabase } = rpcStub([{ game_id: 'g1', score: '7.5000', people: 3 }, { game_id: 'g2', score: 4, people: 3 }]);
  assert.deepEqual(await readTrendingSignals(supabase), [{ game_id: 'g1', score: 7.5, people: 3 }, { game_id: 'g2', score: 4, people: 3 }]);
  assert.deepEqual(calls, [{ name: 'trending_signals', args: { window_days: TRENDING.windowDays, half_life_days: TRENDING.halfLifeDays, min_people: TRENDING.minPeople, min_account_days: TRENDING.minAccountDays } }]);
});

test('the daily job saves the ranked list as it is and reports how many games were kept', async () => {
  const { calls, supabase } = rpcStub(1);
  const entries = [{ game_id: 'g1', people: 3 }, { game_id: 'g2', people: 4 }];
  assert.equal(await saveTrendingGames(supabase, entries), 1);
  assert.deepEqual(calls, [{ name: 'save_trending_games', args: { entries } }]);
});

test('a refused save or read is not swallowed', async () => {
  const { supabase } = rpcStub(null, { code: '42501', message: 'permission denied' });
  await assert.rejects(readTrendingSignals(supabase), { code: '42501' });
  await assert.rejects(saveTrendingGames(supabase, []), { code: '42501' });
});
