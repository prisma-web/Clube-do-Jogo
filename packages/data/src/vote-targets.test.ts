import assert from 'node:assert/strict';
import test from 'node:test';
import type { DataSupabaseClient } from './supabase';
import { addGameToClubVote, addToVoteRefusal, readAddToVoteTarget, removeGameFromClubVote, sendQuickVotingPresence, sendVoteSideEffects } from './vote-targets';

const clubId = '00000000-0000-4000-8000-0000000000c1';
const userId = '00000000-0000-4000-8000-000000000001';

type Filter = [string, unknown];

function fakeSupabase(tables: Record<string, unknown>, rpcs: Record<string, unknown>, inserted: unknown[] = [], insertError: unknown = null) {
  const filters: Record<string, Filter[]> = {};
  const query = (table: string) => {
    filters[table] = [];
    const chain = {
      select: () => chain,
      eq: (column: string, value: unknown) => (filters[table].push([column, value]), chain),
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: tables[table] ?? null, error: null }),
      insert: async (row: unknown) => (inserted.push(row), { error: insertError }),
      delete: () => chain,
      then: (resolve: (value: { data: unknown; error: null }) => void) => resolve({ data: tables[table] ?? [], error: null }),
    };
    return chain;
  };
  const supabase = {
    from: query,
    rpc: async (name: string) => ({ data: rpcs[name] ?? null, error: null }),
  } as unknown as DataSupabaseClient;
  return { supabase, filters };
}

test('the target reads the open cycle, the privacy, the limit and my votes of that vote month', async () => {
  const { supabase, filters } = fakeSupabase(
    {
      club_cycles: { month: '2026-11' },
      votes: [
        { game_id: 'hades', choice: 'would_play' },
        { game_id: 'celeste', choice: 'would_play' },
      ],
    },
    { club_vote_privacy: { secret: true, state: 'hidden', vote_month: '2026-12' }, club_capabilities: { max_votes_per_member: 2 } },
  );
  const target = await readAddToVoteTarget(supabase, { clubId, userId, gameId: 'tunic' });
  assert.deepEqual(target, { clubId, voteMonth: '2026-12', myChoice: null, wouldPlayUsed: 2, voteLimit: 2, locked: false });
  assert.deepEqual(filters.votes, [['club_id', clubId], ['user_id', userId], ['vote_month', '2026-12']]);
  assert.deepEqual(filters.club_cycles, [['club_id', clubId], ['status', 'active']]);
});

test('a club without an open cycle skips reading votes', async () => {
  const { supabase, filters } = fakeSupabase({ club_cycles: null }, {});
  const target = await readAddToVoteTarget(supabase, { clubId, userId, gameId: 'tunic' });
  assert.equal(target.voteMonth, null);
  assert.equal(filters.votes, undefined);
});

test('adding inserts a Jogaria vote and never overwrites an existing one', async () => {
  const inserted: unknown[] = [];
  const { supabase } = fakeSupabase({}, {}, inserted);
  const result = await addGameToClubVote(supabase, { clubId, userId, gameId: 'tunic', voteMonth: '2026-12' });
  assert.deepEqual(result, {
    outcome: 'added',
    error: null,
    effects: [{ kind: 'voting-threshold', clubId, voteMonth: '2026-12', gameId: 'tunic' }],
  });
  assert.deepEqual(inserted, [{ club_id: clubId, user_id: userId, game_id: 'tunic', vote_month: '2026-12', choice: 'would_play', reason: null, reason_text: null }]);
});

test('server refusals become per-club outcomes', async () => {
  const duplicate = { code: '23505', message: 'duplicate key value violates unique constraint' };
  const { supabase } = fakeSupabase({}, {}, [], duplicate);
  const refused = await addGameToClubVote(supabase, { clubId, userId, gameId: 'tunic', voteMonth: '2026-12' });
  assert.equal(refused.outcome, 'already');
  assert.deepEqual(refused.effects, []);
  assert.equal(addToVoteRefusal({ code: 'P0001', message: 'vote_limit_reached', details: '3' }), 'limit');
  assert.equal(addToVoteRefusal({ code: 'P0001', message: 'votes_revealed' }), 'blocked');
  assert.equal(addToVoteRefusal({ code: '42501', message: 'new row violates row-level security policy for table "votes"' }), 'blocked');
  assert.equal(addToVoteRefusal(new TypeError('Failed to fetch')), 'failed');
});

test('undo deletes only my would_play vote on that game in that club and month', async () => {
  const { supabase, filters } = fakeSupabase({}, {});
  assert.deepEqual(await removeGameFromClubVote(supabase, { clubId, userId, gameId: 'tunic', voteMonth: '2026-12' }), { error: null });
  assert.deepEqual(filters.votes, [['club_id', clubId], ['user_id', userId], ['game_id', 'tunic'], ['vote_month', '2026-12'], ['choice', 'would_play']]);
});

test('vote side effects post each push intent to its route and swallow transport failures', async () => {
  const sent: Array<{ path: string; method?: string; body: unknown }> = [];
  const transport = {
    request: async (path: string, init?: RequestInit) => {
      sent.push({ path, method: init?.method, body: JSON.parse(String(init?.body)) });
      if (path.endsWith('voting-threshold')) throw new Error('offline');
      return new Response('{}');
    },
  };
  sendVoteSideEffects(transport, [
    { kind: 'ranking-leader', clubId, voteMonth: '2027-02', previousLeaderId: 'a', leaderId: 'b' },
    { kind: 'voting-threshold', clubId, voteMonth: '2027-02', gameId: 'g1' },
  ]);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent, [
    { path: '/api/push/ranking-leader', method: 'POST', body: { clubId, voteMonth: '2027-02', previousLeaderId: 'a', leaderId: 'b' } },
    { path: '/api/push/voting-threshold', method: 'POST', body: { clubId, action: 'vote-saved', voteMonth: '2027-02', gameId: 'g1' } },
  ]);
});

test('quick voting presence posts the opened and closed intents to the threshold route', async () => {
  const sent: unknown[] = [];
  sendQuickVotingPresence({ request: async (path: string, init?: RequestInit) => (sent.push([path, JSON.parse(String(init?.body))]), new Response('{}')) }, { clubId, voteMonth: '2027-02', action: 'opened' });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent, [['/api/push/voting-threshold', { clubId, voteMonth: '2027-02', action: 'opened' }]]);
});
