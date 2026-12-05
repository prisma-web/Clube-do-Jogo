import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DataSupabaseClient } from '@clube-do-jogo/data';
import { saveQuickVote } from '../../apps/web/src/lib/quick-voting';

function recordingClient() {
  const calls: unknown[][] = [];
  const supabase = {
    from(table: string) {
      calls.push(['from', table]);
      return {
        upsert(values: unknown, options: unknown) {
          calls.push(['upsert', values, options]);
          return Promise.resolve({ data: null, error: null });
        },
      };
    },
  } as unknown as DataSupabaseClient;
  return { calls, supabase };
}

const base = { clubId: 'club-1', userId: 'user-1', gameId: 'game-1', voteMonth: '2027-01' };

test('a quick "Não" saves would_not_play with the chosen reason', async () => {
  const { calls, supabase } = recordingClient();
  await saveQuickVote(supabase, { ...base, choice: 'would_not_play', reason: 'other', reasonText: '  Não curto o gênero ' });
  assert.deepEqual(calls, [
    ['from', 'votes'],
    ['upsert', {
      club_id: 'club-1',
      user_id: 'user-1',
      game_id: 'game-1',
      vote_month: '2027-01',
      choice: 'would_not_play',
      reason: 'other',
      reason_text: 'Não curto o gênero',
    }, { onConflict: 'club_id,user_id,game_id,vote_month' }],
  ]);
});

test('Jogaria and Neutro never carry a reason', async () => {
  const { calls, supabase } = recordingClient();
  await saveQuickVote(supabase, { ...base, choice: 'would_play', reason: 'too_long', reasonText: 'x' });
  await saveQuickVote(supabase, { ...base, choice: 'neutral', reason: 'too_long' });
  const rows = calls.filter(call => call[0] === 'upsert').map(call => call[1] as { choice: string; reason: unknown; reason_text: unknown });
  assert.deepEqual(rows.map(row => [row.choice, row.reason, row.reason_text]), [['would_play', null, null], ['neutral', null, null]]);
});
