import assert from 'node:assert/strict';
import test from 'node:test';
import type { DataSupabaseClient } from './supabase';
import { createDataClient } from './index';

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
