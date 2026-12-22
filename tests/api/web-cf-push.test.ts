import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { NEON, openWebRoutes, ROUTE_CASES, type RouteCase } from '../fixtures/web-routes';

const log = mock.method(console, 'error', () => undefined);
const web = await openWebRoutes('cloudflare');

const entryFor = (route: string, body?: object): RouteCase => {
  const found = ROUTE_CASES.find((entry) => entry.route === route && (!body || Object.entries(body).every(([key, value]) => (entry.body as Record<string, unknown>)[key] === value)));
  assert.ok(found, route);
  return found;
};

type Enqueued = { eventKey: string; userIds: string[]; message: { title: string; body: string; url: string; tag: string } };
const enqueued = () => web.state.enqueued as Enqueued[];

beforeEach(() => {
  web.state.enqueueStatuses = [];
  log.mock.resetCalls();
});

const events: Array<[string, object | undefined, RegExp]> = [
  ['api/push/club-game', undefined, /^club:[0-9a-f-]{36}:club-game:2026-12:[0-9a-f-]{36}$/],
  ['api/push/comment', undefined, /^club:[0-9a-f-]{36}:comment:[0-9a-f-]{36}$/],
  ['api/push/ranking-leader', undefined, /^club:[0-9a-f-]{36}:ranking-leader:2026-12:[0-9a-f-]{36}$/],
  ['api/push/rewards', undefined, /^club:[0-9a-f-]{36}:reward:[0-9a-f-]{36}$/],
  ['api/push/voting-threshold', { action: 'vote-saved' }, /^club:[0-9a-f-]{36}:vote-threshold:2026-12:[0-9a-f-]{36}:\d+$/],
];

for (const [route, body, key] of events)
  test(`/${route} hands the Worker one push per event, with a key that repeats`, async () => {
    await web.call(entryFor(route, body));
    const [first, ...rest] = enqueued();
    assert.deepEqual(rest, []);
    assert.match(first.eventKey, key);
    assert.match(first.eventKey, /^[A-Za-z0-9:._-]{1,200}$/, 'the Worker refuses other keys');
    assert.ok(first.userIds.length > 0);
    assert.ok(first.message.title && first.message.url.startsWith('/') && first.message.tag);
    await web.call(entryFor(route, body));
    assert.equal(enqueued()[0].eventKey, first.eventKey);
  });

test('a failed hand-over is tried again once, with the same key', async () => {
  web.state.enqueueStatuses = [503];
  const response = await web.call(entryFor('api/push/club-game'));
  assert.equal(enqueued().length, 2);
  assert.deepEqual(enqueued()[0], enqueued()[1]);
  assert.deepEqual((await response.json()).native, { queued: 1, configured: true });
});

test('a refused hand-over is not repeated, and the answer says it failed', async () => {
  web.state.enqueueStatuses = [400];
  const response = await web.call(entryFor('api/push/club-game'));
  assert.equal(enqueued().length, 1);
  assert.equal((await response.json()).native.error, 'native_enqueue_failed');
});

function claimsTable({ diesAfterClaim = false } = {}) {
  const reach = globalThis.fetch;
  const table = { claimed: false, diesAfterClaim, restore: () => void (globalThis.fetch = reach) };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (!request.url.startsWith(`${NEON}/push_notification_deliveries`)) {
      if (table.diesAfterClaim && request.url.endsWith('/v1/push/enqueue')) throw new Error('the function died');
      return reach(input, init);
    }
    if (request.method === 'GET') return Response.json(table.claimed ? [{ user_id: 'someone' }] : []);
    if (request.method === 'DELETE') throw new Error('the function died');
    if (table.claimed) return Response.json({ code: '23505', message: 'duplicate key' }, { status: 409 });
    table.claimed = true;
    return new Response(null, { status: 201 });
  }) as typeof fetch;
  return table;
}

test('a reward is marked as sent only once the Worker has it, so a function that dies halfway loses nothing', async (t) => {
  const table = claimsTable({ diesAfterClaim: true });
  t.after(table.restore);
  await web.call(entryFor('api/push/rewards'));
  assert.equal(table.claimed, false);

  table.diesAfterClaim = false;
  await web.call(entryFor('api/push/rewards'));
  assert.equal(enqueued().length, 1);
  assert.equal(table.claimed, true);
});

test('a reward the Worker refused stays unmarked, and the answer says it failed', async (t) => {
  const table = claimsTable();
  t.after(table.restore);
  web.state.enqueueStatuses = [503, 503];
  const response = await web.call(entryFor('api/push/rewards'));
  assert.equal((await response.json()).native.error, 'native_enqueue_failed');
  assert.equal(table.claimed, false);
});

test('a reward already marked as sent is never handed over again', async (t) => {
  const table = claimsTable();
  t.after(table.restore);
  table.claimed = true;
  const response = await web.call(entryFor('api/push/rewards'));
  assert.equal(response.status, 200);
  assert.deepEqual(enqueued(), []);
});

test('several rewards are handed over at the same time, each once and with its own key', async (t) => {
  const reach = globalThis.fetch;
  t.after(() => void (globalThis.fetch = reach));
  let open = 0;
  let mostOpen = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    mostOpen = Math.max(mostOpen, ++open);
    await new Promise((resolve) => setImmediate(resolve));
    open -= 1;
    return reach(input, init);
  }) as typeof fetch;
  const grants = Array.from({ length: 20 }, (_, n) => ({ id: `grant-${n}`, user_id: `user-${n}` }));
  const response = await web.call({ ...entryFor('api/push/rewards'), rows: { user_reward_grants: grants } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).native.queued, 20);
  assert.deepEqual(new Set(enqueued().map(({ eventKey }) => eventKey.split(':reward:')[1])), new Set(grants.map(({ id }) => id)));
  assert.equal(enqueued().length, 20);
  assert.ok(mostOpen > 1 && mostOpen <= 8, `${mostOpen} calls at once`);
});

test('the old worker route says who does the work and opens no connection', async () => {
  for (const entry of ROUTE_CASES.filter(({ route }) => route === 'api/push/worker')) {
    const response = await web.call(entry);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { handledBy: 'cf-api' });
    assert.deepEqual([web.state.data, web.state.outside], [[], []]);
  }
  const refused = await web.call({ route: 'api/push/worker', as: 'visitor', status: 401 });
  assert.equal(refused.status, 401);
  assert.deepEqual(web.state.data, []);
});

test('without the shared secret nothing is sent, and the log names the variable once', async (t) => {
  const { PUSH_ENQUEUE_SECRET } = process.env;
  t.after(() => Object.assign(process.env, { PUSH_ENQUEUE_SECRET }));
  delete process.env.PUSH_ENQUEUE_SECRET;
  for (const route of ['api/push/club-game', 'api/push/rewards', 'api/push/ranking-leader']) {
    const response = await web.call(entryFor(route));
    const answer = await response.json();
    assert.equal(response.status, 200);
    assert.equal(answer.configured, false, route);
    assert.equal(answer.native.configured, false, route);
    assert.deepEqual(enqueued(), []);
    assert.ok(!web.state.data.includes('service POST push_notification_deliveries'), 'a reward that cannot be sent is not marked as sent');
  }
  const lines = log.mock.calls.map((entry) => String(entry.arguments[0]));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /PUSH_ENQUEUE_SECRET/);
});
