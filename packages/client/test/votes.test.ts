import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { QueryClient } from '@tanstack/react-query';
import { createSupabaseDataPort, clearPendingVoteEffects, createDataClient, scopedFetch, VOTE_EFFECT_SETTLE_MS, type Database, type DataSupabaseClient } from '@clube-do-jogo/data';
import { applyMyVote, unvotedRankingItem, voteBallot, type RankingItem, type VoteParticipant } from '@clube-do-jogo/domain';
import { demoGames } from '@clube-do-jogo/domain/demo';
import { keys } from '../src/keys';
import type { ClientSession } from '../src/session';
import { voteActions, voteLedger } from '../src/votes';

const clubId = '00000000-0000-4000-8000-0000000000c1';
const userId = '00000000-0000-4000-8000-000000000001';
const month = '2026-12';
const voteMonth = '2027-01';
const me: VoteParticipant = { id: userId, name: 'Eu', avatar_url: null };

type Reply = { status: number; body?: unknown };

function ranked(index: number, voters: number): RankingItem {
  let item = unvotedRankingItem(demoGames[index], '2026-11-01T00:00:00.000Z');
  for (let n = 0; n < voters; n++) item = applyMyVote(item, { id: `voter-${n}`, name: `Voter ${n}`, avatar_url: null }, 'would_play', 'preference');
  return { ...item, myChoice: null, votedByMe: false };
}

const leader = ranked(1, 2);
const runnerUp = ranked(2, 1);
const mine = applyMyVote(ranked(3, 0), me, 'would_play', 'preference');

function setup({ reply: fixed = { status: 201 }, replies, club = clubId as string | null, isDemo = false, gate }: { reply?: Reply; replies?: (table: string) => Reply; club?: string | null; isDemo?: boolean; gate?: Promise<void> } = {}) {
  const writes: { method: string; table: string }[] = [];
  const network: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const table = url.pathname.split('/').pop() ?? '';
    writes.push({ method: init?.method ?? 'GET', table });
    await gate;
    const reply = replies?.(table) ?? fixed;
    return reply.body === undefined
      ? new Response(null, { status: reply.status })
      : new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } });
  };
  const supabase: DataSupabaseClient = createClient<Database>('https://project.supabase.co', 'anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: club ? scopedFetch(club, network) : network },
  });
  const pushes: { path: string; body: unknown }[] = [];
  const api = {
    request: async (path: string, init?: RequestInit) => {
      pushes.push({ path, body: JSON.parse(String(init?.body)) });
      return new Response('{}');
    },
  };
  const shown: { message: string; tone?: string; undo?: () => void }[] = [];
  const session: ClientSession = {
    ready: true,
    userId,
    isDemo,
    sessionEpoch: 1,
    dataClient: createDataClient({ supabase, api, clubId: club }),
    dataPort: () => createSupabaseDataPort(supabase),
    newId: () => 'id',
    notify: { show: (toast) => void shown.push(toast), dismiss: () => undefined },
  };
  const queryClient = new QueryClient();
  const key = keys.ranking(session, month, false);
  const ranking = [leader, runnerUp, mine];
  queryClient.setQueryData(key, ranking);
  const actions = voteActions(session, queryClient, { month, hidden: false, me });
  const cached = () => queryClient.getQueryData<RankingItem[]>(key);
  const ledger = () => voteLedger.get(voteBallot(club, userId, voteMonth));
  return { actions, writes, pushes, shown, ranking, cached, ledger, session };
}

async function until(done: () => boolean) {
  for (let n = 0; n < 50 && !done(); n++) await new Promise((resolve) => setImmediate(resolve));
  assert.ok(done());
}

test('a saved quick vote writes once, sends the leader push and settles the threshold push', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { actions, writes, pushes } = setup();
  const result = await actions.quickVote(runnerUp, 'would_play');
  assert.deepEqual(result, { saved: true, limitReached: false, error: null });
  assert.deepEqual(writes, [{ method: 'POST', table: 'cast_vote' }]);
  assert.deepEqual(pushes, [
    { path: '/api/push/ranking-leader', body: { clubId, voteMonth, previousLeaderId: leader.game.id, leaderId: runnerUp.game.id } },
  ]);
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS);
  assert.deepEqual(pushes.slice(1), [
    { path: '/api/push/voting-threshold', body: { clubId, action: 'vote-saved', voteMonth, gameId: runnerUp.game.id, gameIds: [runnerUp.game.id] } },
  ]);
});

test('a quick vote the server refuses for the limit is returned as a limit refusal, with no pushes and no ledger entry', async () => {
  const { actions, pushes, ledger } = setup({ reply: { status: 400, body: { code: 'P0001', message: 'vote_limit_reached', details: '3', hint: null } } });
  const result = await actions.quickVote(leader, 'would_play');
  assert.equal(result.saved, false);
  assert.equal(result.limitReached, true);
  assert.ok(result.error);
  assert.deepEqual(pushes, []);
  assert.equal(ledger().has(leader.game.id), false);
});

test('a quick vote that throws before reaching the server is returned as a plain failure', async () => {
  const { actions, writes, pushes } = setup({ club: null });
  const result = await actions.quickVote(leader, 'would_play');
  assert.equal(result.saved, false);
  assert.equal(result.limitReached, false);
  assert.ok(result.error instanceof Error);
  assert.deepEqual(writes, []);
  assert.deepEqual(pushes, []);
});

test('a refused preference rolls the ranking back, shows the error and sends no pushes', async () => {
  const { actions, pushes, shown, ranking, cached } = setup({ reply: { status: 400, body: { code: 'P0001', message: 'vote_limit_reached', details: '3', hint: null } } });
  await actions.setPreference(runnerUp, 'would_play');
  assert.deepEqual(cached(), ranking);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].tone, 'error');
  assert.deepEqual(pushes, []);
});

test('a preference that throws rolls the ranking back and shows the error', async () => {
  const { actions, shown, ranking, cached } = setup({ club: null });
  await actions.setPreference(runnerUp, 'would_play');
  assert.deepEqual(cached(), ranking);
  assert.deepEqual(shown.map((toast) => toast.tone), ['error']);
});

test('removing a vote that keeps the leader settles one leader check, and undoing it sends no push', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { actions, writes, pushes, shown, cached } = setup();
  await actions.setPreference(mine, null);
  assert.deepEqual(writes, [{ method: 'POST', table: 'cast_vote' }]);
  assert.deepEqual(pushes, []);
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS);
  assert.deepEqual(pushes, [
    { path: '/api/push/ranking-leader', body: { clubId, voteMonth, previousLeaderId: leader.game.id, leaderId: null } },
  ]);
  assert.equal(cached()?.find((item) => item.game.id === mine.game.id)?.myChoice ?? null, null);
  const undo = shown[0]?.undo;
  assert.ok(undo);
  undo();
  await until(() => writes.length === 2);
  assert.deepEqual(writes[1], { method: 'POST', table: 'cast_vote' });
  await until(() => cached()?.find((item) => item.game.id === mine.game.id)?.myChoice === 'would_play');
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS);
  assert.equal(pushes.length, 1);
});

test('a vote still saving when the member signs out and another signs in sends nothing once it lands', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let land!: () => void;
  const { actions, writes, pushes } = setup({ gate: new Promise<void>((resolve) => (land = resolve)) });
  const saving = actions.quickVote(runnerUp, 'would_play');
  await until(() => writes.length === 1);
  clearPendingVoteEffects();
  clearPendingVoteEffects();
  land();
  assert.equal((await saving).saved, true);
  t.mock.timers.tick(VOTE_EFFECT_SETTLE_MS * 2);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(pushes, []);
});

test('a quick vote in the demo shows in the ranking at once, survives a refetch and reaches no server', async () => {
  const { actions, writes, pushes, cached, session } = setup({ isDemo: true });
  const result = await actions.quickVote(runnerUp, 'neutral');
  assert.deepEqual(result, { saved: true, limitReached: false, error: null });
  assert.equal(cached()?.find((row) => row.game.id === runnerUp.game.id)?.myChoice, 'neutral');
  const reread = await session.dataClient.readRanking({ userId, isDemo: true, month, historical: false });
  assert.equal(reread.find((row) => row.game.id === runnerUp.game.id)?.myChoice, 'neutral', 'a refetch keeps the vote');
  assert.deepEqual(writes, []);
  assert.deepEqual(pushes, []);
});

test('the counts cast_vote returns replace the cached ones, so the ranking needs no refetch', async () => {
  const counts = { would_play: 5, neutral: 0, would_not_play: 0 };
  const { actions, writes, cached } = setup({ replies: () => ({ status: 200, body: {
    game_id: runnerUp.game.id, vote_month: voteMonth, privacy: 'open', my_choice: 'would_play', counts, leader_id: runnerUp.game.id,
  } }) });
  await actions.setPreference(runnerUp, 'would_play');
  assert.deepEqual(writes, [{ method: 'POST', table: 'cast_vote' }]);
  assert.equal(cached()?.[0].game.id, runnerUp.game.id);
  assert.deepEqual(cached()?.[0].choiceCounts, counts);
  assert.equal(cached()?.[0].myChoice, 'would_play');
});

test('before the cast_vote migration lands the vote falls back to the votes table', async () => {
  const { actions, writes } = setup({ replies: (table) => table === 'cast_vote'
    ? { status: 404, body: { code: 'PGRST202', message: 'Could not find the function public.cast_vote', details: null, hint: null } }
    : { status: 201 } });
  const result = await actions.quickVote(runnerUp, 'would_play');
  assert.deepEqual(result, { saved: true, limitReached: false, error: null });
  assert.deepEqual(writes, [{ method: 'POST', table: 'cast_vote' }, { method: 'POST', table: 'votes' }]);
});
