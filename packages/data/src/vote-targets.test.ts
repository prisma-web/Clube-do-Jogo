import assert from 'node:assert/strict';
import test from 'node:test';
import type { DataSupabaseClient } from './supabase';
import {
  addGameToClubVote,
  addToVoteRefusal,
  readAddToVoteTarget,
  removeGameFromClubVote,
  sendQuickVotingPresence,
  clearPendingVoteEffects,
  MAX_THRESHOLD_GAMES,
  sendVoteSideEffects,
  VOTE_EFFECT_SETTLE_MS,
  voteEffectsGeneration,
} from './vote-targets';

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

const leaderEffect = (previousLeaderId: string | null, leaderId: string | null, voteMonth = '2027-02') =>
  ({ kind: 'ranking-leader' as const, clubId, voteMonth, previousLeaderId, leaderId });
const thresholdEffect = (gameId: string, voteMonth = '2027-03') => ({ kind: 'voting-threshold' as const, clubId, voteMonth, gameId });
const flush = () => new Promise(resolve => setImmediate(resolve));

function recordingTransport() {
  const sent: Array<{ path: string; body: Record<string, unknown> }> = [];
  return { sent, transport: { request: async (path: string, init?: RequestInit) => (sent.push({ path, body: JSON.parse(String(init?.body)) }), new Response('{}')) } };
}

test('vote side effects post a visible leader change at once and swallow transport failures', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(clearPendingVoteEffects);
  const sent: Array<{ path: string; method?: string; body: unknown }> = [];
  const transport = {
    request: async (path: string, init?: RequestInit) => {
      sent.push({ path, method: init?.method, body: JSON.parse(String(init?.body)) });
      if (path.endsWith('voting-threshold')) throw new Error('offline');
      return new Response('{}');
    },
  };
  sendVoteSideEffects(transport, userId, [leaderEffect('a', 'b'), { kind: 'voting-threshold', clubId, voteMonth: '2027-02', gameId: 'g1' }], voteEffectsGeneration());
  await flush();
  assert.deepEqual(sent, [
    { path: '/api/push/ranking-leader', method: 'POST', body: { clubId, voteMonth: '2027-02', previousLeaderId: 'a', leaderId: 'b' } },
  ]);
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS);
  await flush();
  assert.deepEqual(sent.slice(1), [
    { path: '/api/push/voting-threshold', method: 'POST', body: { clubId, action: 'vote-saved', voteMonth: '2027-02', gameId: 'g1', gameIds: ['g1'] } },
  ]);
});

test('votes that keep the visible leader send one trailing leader check once the burst settles', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(clearPendingVoteEffects);
  const { sent, transport } = recordingTransport();
  for (let vote = 0; vote < 10; vote++) {
    sendVoteSideEffects(transport, userId, [leaderEffect('a', 'a')], voteEffectsGeneration());
    t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS - 1);
  }
  await flush();
  assert.deepEqual(sent, [], 'nothing is sent while the burst goes on');
  t.mock.timers.tick(1);
  await flush();
  assert.deepEqual(sent, [{ path: '/api/push/ranking-leader', body: { clubId, voteMonth: '2027-02', previousLeaderId: 'a', leaderId: null } }]);
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS * 2);
  await flush();
  assert.equal(sent.length, 1, 'a settled burst is checked once');
});

test('a visible leader change cancels the pending trailing leader check', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(clearPendingVoteEffects);
  const { sent, transport } = recordingTransport();
  sendVoteSideEffects(transport, userId, [leaderEffect('a', 'a')], voteEffectsGeneration());
  sendVoteSideEffects(transport, userId, [leaderEffect('a', 'b')], voteEffectsGeneration());
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS * 2);
  await flush();
  assert.deepEqual(sent, [{ path: '/api/push/ranking-leader', body: { clubId, voteMonth: '2027-02', previousLeaderId: 'a', leaderId: 'b' } }]);
});

test('a burst of new votes asks for one threshold check per club and vote month, carrying every game of the burst', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(clearPendingVoteEffects);
  const { sent, transport } = recordingTransport();
  for (const gameId of ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9', 'g10']) {
    sendVoteSideEffects(transport, userId, [thresholdEffect(gameId)], voteEffectsGeneration());
    t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS - 1);
  }
  sendVoteSideEffects(transport, userId, [thresholdEffect('g2'), thresholdEffect('g1', '2027-04')], voteEffectsGeneration());
  await flush();
  assert.deepEqual(sent, [], 'nothing is sent while the burst goes on');
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS);
  await flush();
  assert.deepEqual(sent.map(request => request.body), [
    { clubId, action: 'vote-saved', voteMonth: '2027-03', gameId: 'g2', gameIds: ['g1', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9', 'g10', 'g2'] },
    { clubId, action: 'vote-saved', voteMonth: '2027-04', gameId: 'g1', gameIds: ['g1'] },
  ]);
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS * 2);
  await flush();
  assert.equal(sent.length, 2, 'a settled burst is sent once');
});

test('the fiftieth game of a burst sends its chunk at once and the next game starts a new one', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(clearPendingVoteEffects);
  const { sent, transport } = recordingTransport();
  const games = Array.from({ length: MAX_THRESHOLD_GAMES + 1 }, (_, index) => `g${index + 1}`);
  for (const gameId of games) sendVoteSideEffects(transport, userId, [thresholdEffect(gameId)], voteEffectsGeneration());
  await flush();
  assert.deepEqual(sent.map(request => request.body.gameIds), [games.slice(0, MAX_THRESHOLD_GAMES)]);
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS);
  await flush();
  assert.deepEqual(sent.map(request => request.body.gameIds), [games.slice(0, MAX_THRESHOLD_GAMES), [games[MAX_THRESHOLD_GAMES]]]);
});

test('two members voting in the same club and month settle apart, each on their own transport', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(clearPendingVoteEffects);
  const mine = recordingTransport();
  const theirs = recordingTransport();
  const otherUserId = '00000000-0000-4000-8000-000000000002';
  sendVoteSideEffects(mine.transport, userId, [thresholdEffect('g1'), leaderEffect('a', 'a', '2027-03')], voteEffectsGeneration());
  sendVoteSideEffects(theirs.transport, otherUserId, [thresholdEffect('g2'), leaderEffect('a', 'a', '2027-03')], voteEffectsGeneration());
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS);
  await flush();
  assert.deepEqual(mine.sent.map(request => [request.path, request.body.gameIds]), [['/api/push/voting-threshold', ['g1']], ['/api/push/ranking-leader', undefined]]);
  assert.deepEqual(theirs.sent.map(request => [request.path, request.body.gameIds]), [['/api/push/voting-threshold', ['g2']], ['/api/push/ranking-leader', undefined]]);
});

test('clearing pending vote effects on sign-out cancels every settling request', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { sent, transport } = recordingTransport();
  sendVoteSideEffects(transport, userId, [thresholdEffect('g1'), leaderEffect('a', 'a')], voteEffectsGeneration());
  clearPendingVoteEffects();
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS * 2);
  await flush();
  assert.deepEqual(sent, []);
});

test('a vote that resolves after sign-out and a new sign-in schedules and sends nothing for the old member', async (t) => {
  t.after(clearPendingVoteEffects);
  const scheduled = t.mock.method(globalThis, 'setTimeout');
  const { sent, transport } = recordingTransport();
  const since = voteEffectsGeneration();
  clearPendingVoteEffects();
  clearPendingVoteEffects();
  sendVoteSideEffects(transport, userId, [thresholdEffect('g1'), leaderEffect('a', 'b'), leaderEffect('a', 'a', '2027-04')], since);
  await flush();
  assert.equal(scheduled.mock.callCount(), 0);
  assert.deepEqual(sent, []);
});

test('quick voting presence posts the opened and closed intents to the threshold route', async () => {
  const sent: unknown[] = [];
  sendQuickVotingPresence({ request: async (path: string, init?: RequestInit) => (sent.push([path, JSON.parse(String(init?.body))]), new Response('{}')) }, { clubId, voteMonth: '2027-02', action: 'opened' });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent, [['/api/push/voting-threshold', { clubId, voteMonth: '2027-02', action: 'opened' }]]);
});
