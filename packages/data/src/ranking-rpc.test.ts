import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createDataClient } from './index';

const clubId = '00000000-0000-4000-8000-0000000000c1';
const userId = '00000000-0000-4000-8000-000000000001';

test('ranking usa club_ranking com o mês de voto e converte o resultado compacto', async () => {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  const supabase = {
    rpc: async (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args });
      return {
        data: {
          mode: 'live',
          items: [{
            game: { id: 'hades', title: 'Hades', duration_hours: 22, average_rating: 90, image_url: null },
            added_at: '2026-12-01T10:00:00.000Z',
            would_play: [{ id: userId, name: 'Ana', avatar_url: null, reason: 'other', reasonText: 'Quero jogar' }],
            would_not_play: [],
            would_play_count: 1,
            would_not_play_count: 0,
            points: 1,
            completed_by: [],
            completed_count: 0,
            completed_by_me: false,
            my_choice: 'would_play',
            my_reason: 'other',
            my_reason_text: 'Quero jogar',
            in_backlog: true,
          }],
        },
        error: null,
      };
    },
  } as unknown as SupabaseClient;

  const items = await createDataClient({ supabase, clubId }).readRanking({
    userId,
    isDemo: false,
    month: '2026-11',
  });

  assert.deepEqual(calls, [{
    name: 'club_ranking',
    args: { target_club: clubId, vote_month: '2026-12' },
  }]);
  assert.equal(items[0]?.game.description, '');
  assert.equal(items[0]?.myReasonText, 'Quero jogar');
  assert.deepEqual(items[0]?.voters, [{ id: userId, name: 'Ana', avatar_url: null }]);
  assert.equal(items[0]?.inBacklog, true);
});

test('ranking volta ao caminho anterior somente quando PostgREST ainda não conhece club_ranking', async () => {
  const calls: string[] = [];
  const voteQuery = {
    select() { return voteQuery; },
    eq() { return voteQuery; },
    then(resolve: (value: { data: never[]; error: null }) => unknown) {
      calls.push('votes');
      return Promise.resolve(resolve({ data: [], error: null }));
    },
  };
  const supabase = {
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'Function not found' } }),
    from: (table: string) => {
      assert.equal(table, 'votes');
      return voteQuery;
    },
  } as unknown as SupabaseClient;

  const items = await createDataClient({ supabase, clubId }).readRanking({ userId, isDemo: false, month: '2026-11' });
  assert.deepEqual(items, []);
  assert.deepEqual(calls, ['votes']);
});
