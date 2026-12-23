import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createSupabaseDataPort, createDataClient, demoClubMembers, scopedFetch, type Database, type DataSupabaseClient } from '@clube-do-jogo/data';
import { trackVote, voteBallot, type RankingItem } from '@clube-do-jogo/domain';
import { clubMembersQuery, rankingQuery } from '../src/club';
import { keys } from '../src/keys';
import { createQueryClient, staleTimeOf } from '../src/query-cache';
import type { ClientSession } from '../src/session';
import { voteLedger } from '../src/votes';

const clubId = '00000000-0000-4000-8000-0000000000c1';
const otherClubId = '00000000-0000-4000-8000-0000000000c2';
const userId = '00000000-0000-4000-8000-000000000001';
const month = '2026-12';

function session(overrides: Partial<ClientSession> = {}): ClientSession {
  return {
    ready: true,
    userId: 'demo-user',
    isDemo: true,
    sessionEpoch: 1,
    dataClient: createDataClient({ clubId }),
    dataPort: () => null,
    newId: () => 'id',
    notify: { show: () => undefined, dismiss: () => undefined },
    ...overrides,
  };
}

function liveSession(club: string | null) {
  const requests: string[] = [];
  const network: typeof fetch = async (input) => {
    requests.push(new URL(input instanceof Request ? input.url : String(input)).pathname);
    return new Response(JSON.stringify({ mode: 'live', privacy: 'open', me: null, people: [], items: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const supabase: DataSupabaseClient = createClient<Database>('https://project.supabase.co', 'anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: club ? scopedFetch(club, network) : network },
  });
  return { requests, session: session({ isDemo: false, userId, dataClient: createDataClient({ supabase, clubId: club }), dataPort: () => createSupabaseDataPort(supabase) }) };
}

test('rankingQuery reads the club ranking under the club-scoped ranking key', async () => {
  const queryClient = createQueryClient();
  const demo = session();
  const options = rankingQuery(demo, month, false);
  assert.deepEqual(options.queryKey, keys.ranking(demo, month, false));
  assert.notDeepEqual(options.queryKey, rankingQuery(session({ dataClient: createDataClient({ clubId: otherClubId }) }), month, false).queryKey);

  await queryClient.prefetchQuery(options);

  const cached = queryClient.getQueryData<RankingItem[]>(keys.ranking(demo, month, false));
  const direct = await demo.dataClient.readRanking({ userId: 'demo-user', isDemo: true, month, historical: false });
  assert.deepEqual(cached?.map(item => [item.game.id, item.totalPoints]), direct.map(item => [item.game.id, item.totalPoints]));
  assert.equal(rankingQuery(session({ ready: false }), month, false).enabled, false);
  assert.equal(rankingQuery(demo, '', false).enabled, false);
  queryClient.clear();
});

test('a prefetched live ranking covers votes saved before it started, so the ledger settles them', async () => {
  const { session: live, requests } = liveSession(clubId);
  const queryClient = createQueryClient();
  const ballot = voteBallot(clubId, userId, '2027-01');
  await trackVote(voteLedger, ballot, 'hades', 'would_play', async () => ({ error: null }));
  const pending = voteLedger.get(ballot);
  voteLedger.settle(ballot);
  assert.deepEqual(voteLedger.get(ballot), pending);

  await queryClient.prefetchQuery(rankingQuery(live, month, false));
  voteLedger.settle(ballot);

  assert.deepEqual(requests, ['/rest/v1/rpc/club_ranking_compact']);
  assert.deepEqual(queryClient.getQueryData(keys.ranking(live, month, false)), []);
  assert.notDeepEqual(voteLedger.get(ballot), pending);
  assert.deepEqual(voteLedger.get(ballot), voteLedger.get('none:anonymous:2027-01'));
  queryClient.clear();
});

test('clubMembersQuery reads the demo members and stays off without a club', async () => {
  const queryClient = createQueryClient();
  const demo = session();
  const options = clubMembersQuery(demo, true);
  assert.deepEqual(options.queryKey, keys.members(demo, true));

  assert.deepEqual(await queryClient.fetchQuery(options), demoClubMembers('demo-user'));
  assert.equal(options.enabled, true);
  assert.equal(clubMembersQuery(liveSession(null).session, false).enabled, false);
  assert.equal(clubMembersQuery(liveSession(clubId).session, false).enabled, true);
  queryClient.clear();
});

test('staleTimeOf leaves the client default when no staleTime is given', () => {
  const queryClient = createQueryClient();
  const queryKey = ['probe'];
  assert.equal(queryClient.defaultQueryOptions({ queryKey, ...staleTimeOf({}) }).staleTime, 60_000);
  assert.equal(queryClient.defaultQueryOptions({ queryKey, ...staleTimeOf({ staleTime: 0 }) }).staleTime, 0);
  assert.equal(queryClient.defaultQueryOptions({ queryKey, staleTime: undefined }).staleTime, undefined);
  queryClient.clear();
});
