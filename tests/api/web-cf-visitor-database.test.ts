import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { visitorLabels } from '@clube-do-jogo/domain';
import { openWebRoutes } from '../fixtures/web-routes';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const SLEEPS_AFTER = 5 * MINUTE;
const SMALLEST_COMPUTE = 0.25;
const MONTHLY_QUOTA = 100;

mock.method(console, 'error', () => undefined);
mock.method(console, 'warn', () => undefined);
let now = Date.UTC(2026, 11, 20);
mock.timers.enable({ apis: ['Date'], now });
const web = await openWebRoutes('cloudflare');
process.env.VISITOR_LIMIT_SECRET = 'visitor-limit-secret';
web.state.visitorVerdict = 'ok';
const { clubMetadata } = await import('../../apps/web/src/lib/share-preview/pages');
const { DataClient } = await import('@clube-do-jogo/data');

const LIST = '55555555-5555-4555-8555-555555555555';
const OWNER = '22222222-2222-4222-8222-222222222222';
web.state.rpcs = {
  public_profile: () => ({ id: OWNER, name: 'Bia', can_view: true, profile_locked: false }),
  public_club_card: () => null,
};
web.state.tables = { game_lists: () => [{ id: LIST, owner_id: OWNER, title: 'Lista', visibility: 'public', items: [] }] };

const passTime = (time: number) => mock.timers.setTime((now += time));
const list = (as: 'visitor' | 'member' = 'visitor') => web.call({ route: 'api/lists/[id]', params: { id: LIST }, as, status: 200 });

beforeEach(() => {
  passTime(DAY - (now % DAY));
});

async function awakeFor(length: number, every: number, visit: () => Promise<unknown>): Promise<number> {
  let awakeUntil = 0;
  let awake = 0;
  for (const end = now + length; now < end; passTime(every)) {
    web.state.data = [];
    await visit();
    if (!web.state.data.length) continue;
    awake += now + SLEEPS_AFTER - Math.max(now, awakeUntil);
    awakeUntil = now + SLEEPS_AFTER;
  }
  return awake;
}

const monthly = (awake: number) => (awake / HOUR) * SMALLEST_COMPUTE * 31;

test('a visitor asking for lists without pause cannot keep the club database awake', async () => {
  const spent = monthly(await awakeFor(DAY, MINUTE, () => list()));
  assert.ok(spent > 10 && spent <= 30, `${spent.toFixed(1)} of ${MONTHLY_QUOTA} CU-hours`);
});

test('a visitor asking for club links that do not exist cannot keep the club database awake', async () => {
  let asked = 0;
  const spent = monthly(await awakeFor(DAY, MINUTE, () => clubMetadata(`clube-inexistente-${(asked += 1)}`)));
  assert.ok(spent > 10 && spent <= 25, `${spent.toFixed(1)} of ${MONTHLY_QUOTA} CU-hours`);
});

async function untilPaused() {
  for (let asked = 0; asked < 200; asked += 1) {
    const response = await list();
    if (response.status !== 200) return response;
    passTime(MINUTE);
  }
  throw new Error('never paused');
}

test('during the pause the visitor gets a clear message, members keep reading, and visits come back by themselves', async () => {
  const paused = await untilPaused();
  assert.equal(paused.status, 429);
  assert.equal(paused.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(web.state.data, []);
  assert.deepEqual(await paused.json(), { error: visitorLabels.paused });
  const reader = new DataClient({ clubId: null, port: null, api: { request: async () => list() } });
  await assert.rejects(reader.explore.readPublicList(LIST), { message: visitorLabels.paused, code: '429' });

  await web.renewSession();
  assert.equal((await list('member')).status, 200);
  assert.ok(web.state.data.every((read) => read.startsWith('member ')));

  passTime(Number(paused.headers.get('retry-after')) * 1000);
  assert.equal((await list()).status, 200);
});

test('a server that starts later knows the visits the others already answered', async () => {
  await untilPaused();
  const { withVisitorDatabase } = (await import(`../../apps/web/src/lib/visitor-database?${now}`)) as typeof import('../../apps/web/src/lib/visitor-database');
  await assert.rejects(withVisitorDatabase(async (open) => open()), { name: 'VisitorDatabasePausedError' });
});

test('the page and the API, compiled apart, count the same windows', async () => {
  await list();
  const windows = [...web.state.dataCache.keys()].filter((key) => key.startsWith('visitor-database,'));
  assert.ok(windows.length);
  for (const key of windows) assert.doesNotMatch(key, /=>|function/);
});

test('a server that freezes in the middle of a read has already told the others, on a page and on a club link', async () => {
  const load = async (copy: string) => (await import(`../../apps/web/src/lib/visitor-database?${copy}${now}`)) as typeof import('../../apps/web/src/lib/visitor-database');
  const { unstable_cache } = await import('next/cache');
  for (const budget of ['page', 'club'] as const) {
    const before = web.state.dataCache.size;
    const { withVisitorDatabase } = await load(budget);
    void withVisitorDatabase((open) => unstable_cache(async () => (open(), new Promise<never>(() => undefined)), [`frozen-${budget}`])(), budget);
    await new Promise((done) => setImmediate(done));
    assert.equal(web.state.dataCache.size, before + 1, budget);
  }
});

test('without the shared cache each server still pauses visitors by its own count', async () => {
  const kept = mock.method(web.state.dataCache, 'set', () => web.state.dataCache);
  assert.equal((await untilPaused()).status, 429);
  kept.mock.restore();
});
