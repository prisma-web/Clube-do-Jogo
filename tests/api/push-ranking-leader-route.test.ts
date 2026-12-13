import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const CLUB = '00000000-0000-4000-8000-000000000001';
const ALPHA = '00000000-0000-4000-8000-0000000000a1';
const BETA = '00000000-0000-4000-8000-0000000000b1';
const voteMonth = '2027-01';

type Notification = { eventKey: string; sendWeb?: boolean };

let secret = false;
let votes: Array<{ game_id: string; choice: string }> = [];
let storedLeader: string | null | undefined;
const dispatched: Notification[] = [];

const tables: Record<string, () => unknown[]> = {
  votes: () => votes,
  games: () => [
    { id: ALPHA, title: 'Alpha' },
    { id: BETA, title: 'Beta' },
  ],
  club_memberships: () => [],
};

function claimLeader({ expected_previous_leader_id: expected, new_leader_id: next }: { expected_previous_leader_id: string | null; new_leader_id: string | null }) {
  if (storedLeader === undefined) {
    storedLeader = next;
    return expected !== null && expected !== next && next !== null;
  }
  if (storedLeader === next) return false;
  const stored = storedLeader;
  storedLeader = next;
  return stored !== null && next !== null;
}

mock.module('../../apps/web/src/lib/supabase/server', {
  exports: { createClient: async () => ({ rpc: async () => ({ data: { secret }, error: null }) }) },
});
mock.module('../../apps/web/src/lib/request-user', {
  exports: { requestUserId: async () => 'member-me', databaseErrorResponse: () => new Response(null, { status: 500 }) },
});
mock.module('../../apps/web/src/lib/supabase/admin', {
  exports: {
    createAdminClient: () => ({
      from: (table: string) => {
        const builder = {
          select: () => builder,
          eq: () => builder,
          in: () => builder,
          then: (resolve: (result: { data: unknown[]; error: null }) => void) => resolve({ data: tables[table](), error: null }),
        };
        return builder;
      },
      rpc: async (_name: string, args: Parameters<typeof claimLeader>[0]) => {
        await new Promise((resolve) => setImmediate(resolve));
        return { data: claimLeader(args), error: null };
      },
    }),
  },
});
mock.module('../../apps/web/src/lib/push', {
  exports: {
    clubPath: (club: { slug: string }, path: string) => `/c/${club.slug}${path}`,
    resolvePushClub: async () => ({ id: CLUB, name: 'Clube', slug: 'clube' }),
    isPushConfigured: () => true,
    isNativePushConfigured: () => true,
    dispatchClubPushNotification: async (_admin: unknown, notification: Notification) => (dispatched.push(notification), { sent: 1 }),
  },
});

const route = import('../../apps/web/src/app/api/push/ranking-leader/route');

async function check(body: Record<string, unknown>) {
  const { POST } = await route;
  const response = await POST(
    new Request('http://localhost/api/push/ranking-leader', {
      method: 'POST',
      body: JSON.stringify({ clubId: CLUB, voteMonth, ...body }),
    }),
  );
  return response.json();
}

const ballots = (counts: Record<string, number>) =>
  Object.entries(counts).flatMap(([gameId, count]) => Array.from({ length: count }, () => ({ game_id: gameId, choice: 'would_play' })));

beforeEach(() => {
  secret = false;
  votes = [];
  storedLeader = ALPHA;
  dispatched.length = 0;
});

test('two trailing checks after concurrent votes that each kept Alpha locally announce Beta once', async () => {
  votes = ballots({ [ALPHA]: 2, [BETA]: 3 });
  const trailing = { previousLeaderId: ALPHA, leaderId: null };
  const [first, second] = await Promise.all([check(trailing), check(trailing)]);
  assert.deepEqual([first.changed, second.changed].sort(), [false, true]);
  assert.equal(storedLeader, BETA);
  assert.deepEqual(
    dispatched.map(({ eventKey, sendWeb }) => [eventKey, sendWeb]),
    [
      [`ranking-leader:${voteMonth}:${BETA}`, true],
      [`ranking-leader:${voteMonth}:${BETA}`, false],
    ],
  );
});

test('a trailing check while Alpha still leads on the server announces nothing', async () => {
  votes = ballots({ [ALPHA]: 3, [BETA]: 2 });
  assert.equal((await check({ previousLeaderId: ALPHA, leaderId: null })).changed, false);
  assert.equal(storedLeader, ALPHA);
  assert.deepEqual(dispatched, []);
});

test('a trailing check in a secret vote announces nothing', async () => {
  secret = true;
  votes = ballots({ [ALPHA]: 2, [BETA]: 3 });
  assert.deepEqual(await check({ previousLeaderId: ALPHA, leaderId: null }), { sent: 0, changed: false, secret: true });
  assert.deepEqual(dispatched, []);
});
