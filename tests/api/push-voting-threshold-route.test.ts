import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const CLUB = '00000000-0000-4000-8000-000000000001';
const ME = 'member-me';
const voteMonth = '2027-01';
const game = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [G1, G2] = [game(1), game(2)];

type Vote = { id: string; game_id: string; user_id: string; created_at: string };

let votes: Vote[] = [];
let maxRows = 1000;
const filters: Array<[string, unknown]> = [];
const claims: unknown[] = [];
const dispatched: unknown[] = [];

mock.module('../../apps/web/src/lib/supabase/server', { exports: { createClient: async () => ({}) } });
mock.module('../../apps/web/src/lib/request-user', {
  exports: { requestUserId: async () => ME, databaseErrorResponse: () => new Response(null, { status: 500 }) },
});
mock.module('../../apps/web/src/lib/supabase/admin', {
  exports: {
    createAdminClient: () => ({
      from: () => {
        let gameIds: string[] = [];
        const builder = {
          select: () => builder,
          eq: (column: string, value: unknown) => (filters.push([column, value]), builder),
          in: (column: string, value: string[]) => (filters.push([column, value]), (gameIds = value), builder),
          order: () => builder,
          then: (resolve: (result: { data: Vote[]; error: null }) => void) => {
            const rows = votes
              .filter((vote) => gameIds.includes(vote.game_id))
              .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
              .slice(0, maxRows);
            resolve({ data: rows, error: null });
          },
        };
        return builder;
      },
      rpc: async (_name: string, args: unknown) => {
        claims.push(args);
        return { data: [{ recipient_user_id: 'member-other', notification_sequence: 1 }], error: null };
      },
    }),
  },
});
mock.module('../../apps/web/src/lib/push', {
  exports: {
    clubPath: (club: { slug: string }, path: string) => `/c/${club.slug}${path}`,
    resolvePushClub: async () => ({ id: CLUB, name: 'Clube', slug: 'clube' }),
    dispatchClubPushNotification: async (_admin: unknown, notification: unknown) => (dispatched.push(notification), { sent: 1 }),
  },
});

const route = import('../../apps/web/src/app/api/push/voting-threshold/route');

async function saved(body: Record<string, unknown>) {
  const { POST } = await route;
  const response = await POST(
    new Request('http://localhost/api/push/voting-threshold', {
      method: 'POST',
      body: JSON.stringify({ clubId: CLUB, action: 'vote-saved', voteMonth, ...body }),
    }),
  );
  return { status: response.status, body: await response.json() };
}

let clock = 0;
function cast(gameId: string, userId: string): Vote {
  clock += 1;
  return { id: `vote-${String(clock).padStart(6, '0')}`, game_id: gameId, user_id: userId, created_at: new Date(Date.UTC(2027, 0, 1, 0, 0, clock)).toISOString() };
}
const castAll = (rows: Array<[string, string]>) => rows.map(([gameId, userId]) => cast(gameId, userId));

beforeEach(() => {
  votes = [];
  maxRows = 1000;
  filters.length = 0;
  claims.length = 0;
  dispatched.length = 0;
});

test('a settled burst claims the threshold when any of its games got its first vote from me', async () => {
  votes = castAll([
    [G1, 'member-other'],
    [G2, ME],
    [G1, ME],
  ]);
  const result = await saved({ gameId: G1, gameIds: [G2, G1] });
  assert.equal(result.status, 200);
  assert.deepEqual(filters, [['club_id', CLUB], ['vote_month', voteMonth], ['game_id', [G1, G2]]]);
  assert.deepEqual(claims, [{ target_club_id: CLUB, target_vote_month: voteMonth, source_user_id: ME }]);
  assert.equal(dispatched.length, 1);
});

test('a burst of games other members brought claims nothing', async () => {
  votes = castAll([
    [G1, 'member-other'],
    [G1, ME],
    [G2, 'member-other'],
  ]);
  assert.deepEqual((await saved({ gameId: G2, gameIds: [G1, G2] })).body, { sent: 0, changed: false });
  assert.deepEqual(claims, []);
});

test('a client that sends one game still works', async () => {
  votes = castAll([[G1, ME]]);
  assert.equal((await saved({ gameId: G1 })).status, 200);
  assert.deepEqual(filters.at(-1), ['game_id', [G1]]);
  assert.equal(claims.length, 1);
});

test('a vote-saved without a valid game list is refused before reading votes', async () => {
  const refused = [
    {},
    { gameIds: [] },
    { gameIds: [42, ''] },
    { gameIds: G1 },
    { gameIds: null },
    { gameId: 'g1' },
    { gameId: G1, gameIds: [G2, 'not-a-uuid'] },
    { gameId: 7, gameIds: [G1] },
    { gameIds: Array.from({ length: 51 }, (_, n) => game(n)) },
    { gameId: game(99), gameIds: Array.from({ length: 50 }, (_, n) => game(n)) },
  ];
  for (const body of refused) {
    const result = await saved(body);
    assert.equal(result.status, 400, JSON.stringify(body));
    assert.deepEqual(result.body, { error: 'Dados inválidos.' });
  }
  assert.equal(filters.length, 0);
});

test('a full chunk of fifty games with a repeat reads each game once', async () => {
  votes = castAll([[G1, ME]]);
  const distinct = Array.from({ length: 49 }, (_, n) => game(n));
  assert.equal((await saved({ gameId: distinct[0], gameIds: [...distinct, distinct[1]] })).status, 200);
  assert.deepEqual(filters.at(-1), ['game_id', distinct]);
});

function crowdedBurst() {
  const crowded = Array.from({ length: 21 }, (_, n) => game(n + 1));
  const mine = game(22);
  for (const gameId of crowded) for (let n = 0; n < 48; n++) votes.push(cast(gameId, `member-${n}`));
  votes.push(cast(mine, ME));
  return { crowded, mine };
}

test('a burst whose older votes fill the row cap still finds the game I brought first', async () => {
  const { crowded, mine } = crowdedBurst();
  assert.equal(votes.length, 1009);
  assert.equal((await saved({ gameId: mine, gameIds: [...crowded, mine] })).status, 200);
  assert.deepEqual(filters.filter(([column]) => column === 'game_id'), [['game_id', [mine, ...crowded]], ['game_id', [mine]]]);
  assert.deepEqual(claims, [{ target_club_id: CLUB, target_vote_month: voteMonth, source_user_id: ME }]);
});

test('a small row cap narrows the burst pass by pass until it reaches my first vote', async () => {
  maxRows = 10;
  const { crowded, mine } = crowdedBurst();
  assert.equal((await saved({ gameId: mine, gameIds: [...crowded, mine] })).status, 200);
  const passes = filters.filter(([column]) => column === 'game_id').map(([, ids]) => ids as string[]);
  assert.equal(passes.length, 22);
  assert.deepEqual(passes.at(-1), [mine]);
  assert.equal(claims.length, 1);
});

test('a burst none of whose games has a vote left reads once and claims nothing', async () => {
  votes = castAll([[G1, 'member-other']]);
  assert.deepEqual((await saved({ gameId: G2, gameIds: [G2] })).body, { sent: 0, changed: false });
  assert.deepEqual(filters.filter(([column]) => column === 'game_id'), [['game_id', [G2]]]);
  assert.deepEqual(claims, []);
});

test('the same game in upper and lower case counts once toward the fifty', async () => {
  const lettered = '00000000-0000-4000-8000-00000000abcd';
  votes = castAll([[lettered, ME]]);
  const others = Array.from({ length: 49 }, (_, n) => game(n + 100));
  assert.equal((await saved({ gameId: lettered.toUpperCase(), gameIds: [lettered, ...others] })).status, 200);
  assert.deepEqual(filters.find(([column]) => column === 'game_id'), ['game_id', [lettered, ...others]]);
  assert.equal(claims.length, 1);
});
