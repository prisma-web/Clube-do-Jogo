import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { applyMyVote, optimisticRanking, unvotedRankingItem } from '@clube-do-jogo/domain';
import { demoGames } from '@clube-do-jogo/domain/demo';
import { createDataClient, DataClient, DataError, VOTE_CONFLICT_KEY, voteLimitCap, voteSideEffectRequest } from './index';
import { scopedFetch } from './club-scope';
import type { Database, DataSupabaseClient } from './supabase';

const clubId = '00000000-0000-4000-8000-0000000000c1';
const userId = '00000000-0000-4000-8000-000000000001';
const voteMonth = '2027-01';

interface RecordedRequest {
  method: string;
  url: URL;
  body: unknown;
}

type Reply = { status: number; body?: unknown };

function recordingSupabase(reply: Reply = { status: 201 }, scoped = true) {
  const requests: RecordedRequest[] = [];
  const network: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    requests.push({ method: init?.method ?? 'GET', url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
    return reply.body === undefined
      ? new Response(null, { status: reply.status })
      : new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } });
  };
  const supabase: DataSupabaseClient = createClient<Database>('https://project.supabase.co', 'anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: scoped ? scopedFetch(clubId, network) : network },
  });
  return { supabase, requests };
}

function filters(url: URL): string[] {
  return [...url.searchParams.entries()].map(([name, value]) => `${name}=${value}`).sort();
}

function rpcBody(gameId: string, choice: string | null, reason: string | null = null, reasonText: string | null = null) {
  return { target_club: clubId, target_vote_month: voteMonth, target_game: gameId, target_choice: choice, target_reason: reason, target_reason_text: reasonText };
}

test('saving and removing a vote is one cast_vote call carrying the club, game, month and choice', async () => {
  const { supabase, requests } = recordingSupabase({ status: 200, body: null }, false);
  const data = new DataClient({ supabase, clubId });
  await data.castVote({ userId, gameId: 'hades', voteMonth, choice: 'would_not_play', reason: 'other', reasonText: '  Não curto o gênero ' });
  await data.removeVote({ userId, gameId: 'hades', voteMonth });
  assert.deepEqual(requests.map(request => [request.method, request.url.pathname, request.body]), [
    ['POST', '/rest/v1/rpc/cast_vote', rpcBody('hades', 'would_not_play', 'other', 'Não curto o gênero')],
    ['POST', '/rest/v1/rpc/cast_vote', rpcBody('hades', null)],
  ]);
});

test('Jogaria and Neutro never carry a reason', async () => {
  const { supabase, requests } = recordingSupabase({ status: 200, body: null });
  const data = new DataClient({ supabase, clubId });
  await data.castVote({ userId, gameId: 'hades', voteMonth, choice: 'would_play', reason: 'too_long', reasonText: 'x' });
  await data.castVote({ userId, gameId: 'hades', voteMonth, choice: 'neutral', reason: 'too_long' });
  assert.deepEqual(requests.map(request => request.body), [rpcBody('hades', 'would_play'), rpcBody('hades', 'neutral')]);
});

test('while cast_vote is missing on the server, votes use the same upsert and delete the web did inline', async () => {
  const requests: RecordedRequest[] = [];
  const network: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    requests.push({ method: init?.method ?? 'GET', url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
    if (url.pathname.endsWith('/rpc/cast_vote'))
      return new Response(JSON.stringify({ code: 'PGRST202', message: 'Could not find the function', details: null, hint: null }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    return new Response(null, { status: 201 });
  };
  const supabase: DataSupabaseClient = createClient<Database>('https://project.supabase.co', 'anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: network },
  });
  const data = new DataClient({ supabase, clubId });
  const saved = await data.castVote({ userId, gameId: 'hades', voteMonth, choice: 'would_not_play', reason: 'other', reasonText: '  Não curto o gênero ' });
  const removed = await data.removeVote({ userId, gameId: 'hades', voteMonth });
  assert.equal(saved.error, null);
  assert.equal(removed.error, null);
  const [, upsert, , deletion] = requests;
  assert.equal(upsert.url.pathname, '/rest/v1/votes');
  assert.equal(upsert.url.searchParams.get('on_conflict'), VOTE_CONFLICT_KEY);
  assert.deepEqual(upsert.body, { club_id: clubId, user_id: userId, game_id: 'hades', vote_month: voteMonth, choice: 'would_not_play', reason: 'other', reason_text: 'Não curto o gênero' });
  assert.equal(deletion.method, 'DELETE');
  assert.deepEqual(filters(deletion.url), [`club_id=eq.${clubId}`, 'game_id=eq.hades', `user_id=eq.${userId}`, `vote_month=eq.${voteMonth}`]);
});

test('a saved first vote returns its push intents; its undo returns none', async () => {
  const { supabase } = recordingSupabase();
  const data = createDataClient({ supabase, clubId });
  const previous = [applyMyVote(unvotedRankingItem(demoGames[1], ''), { id: 'bia', name: 'Bia', avatar_url: null }, 'would_play', 'preference')];
  const me = { id: userId, name: 'Eu', avatar_url: null };
  const next = optimisticRanking(previous, { gameId: demoGames[2].id, game: demoGames[2], choice: 'would_play' }, me, 'preference');
  const saved = await data.castVote(
    { userId, gameId: demoGames[2].id, voteMonth, choice: 'would_play' },
    { previousChoice: null, ranking: { previous, next, hidden: false } },
  );
  assert.deepEqual(saved.effects.map(effect => effect.kind), ['ranking-leader', 'voting-threshold']);
  assert.deepEqual(saved.effects.map(voteSideEffectRequest), [
    { route: 'pushRankingLeader', body: { clubId, voteMonth, previousLeaderId: demoGames[1].id, leaderId: demoGames[2].id } },
    { route: 'pushVotingThreshold', body: { clubId, action: 'vote-saved', voteMonth, gameId: demoGames[2].id } },
  ]);
  const undo = await data.undoVote({ userId, gameId: demoGames[2].id, voteMonth, choice: 'neutral' });
  assert.deepEqual(undo.effects, []);
});

test('a refused vote returns the server error untouched and no push intents, so the caller reverts', async () => {
  const { supabase } = recordingSupabase({ status: 400, body: { code: 'P0001', message: 'vote_limit_reached', details: '3', hint: null } });
  const result = await new DataClient({ supabase, clubId }).castVote(
    { userId, gameId: 'hades', voteMonth, choice: 'would_play' },
    { previousChoice: null },
  );
  assert.ok(result.error);
  assert.deepEqual(result.effects, []);
  assert.equal(voteLimitCap(result.error), 3);
});

test('a vote outside a club is refused before touching the server', async () => {
  const { supabase, requests } = recordingSupabase();
  await assert.rejects(
    new DataClient({ supabase }).castVote({ userId, gameId: 'hades', voteMonth, choice: 'would_play' }),
    (error: unknown) => error instanceof DataError && /Escolha um clube/.test(error.message),
  );
  assert.deepEqual(requests, []);
});

test('the vote limit comes from the club capabilities; demo has its own; unknown values mean no limit', async () => {
  const limited = recordingSupabase({ status: 200, body: { max_votes_per_member: 3 } });
  assert.equal(await new DataClient({ supabase: limited.supabase, clubId }).readVoteLimit(false), 3);
  assert.equal(limited.requests[0].url.pathname, '/rest/v1/rpc/club_capabilities');
  assert.deepEqual(limited.requests[0].body, { target_club: clubId });
  const unlimited = recordingSupabase({ status: 200, body: { max_votes_per_member: null } });
  assert.equal(await new DataClient({ supabase: unlimited.supabase, clubId }).readVoteLimit(false), null);
  const zero = recordingSupabase({ status: 200, body: { max_votes_per_member: 0 } });
  assert.equal(await new DataClient({ supabase: zero.supabase, clubId }).readVoteLimit(false), null);
  assert.equal(await new DataClient().readVoteLimit(true), 3);
});
