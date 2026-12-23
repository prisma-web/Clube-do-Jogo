import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { caseName, CF_API, distinct, NEON, openWebRoutes, ROUTE_CASES } from '../fixtures/web-routes';

const log = mock.method(console, 'error', () => undefined);
const web = await openWebRoutes('cloudflare');
await web.call({ route: 'api/explore', as: 'visitor', query: 'anonymous=1', status: 200 });
const { serverSecret } = await import('../../apps/web/src/lib/server-secret');
const { catalogDatabaseUrl } = await import('../../apps/web/src/lib/catalog');

const lines = () => log.mock.calls.map((entry) => String(entry.arguments[0]));

test('every route handler has a case, so a new one cannot skip the Supabase guard', () => {
  assert.deepEqual(distinct(ROUTE_CASES.map(({ method = 'GET', route }) => `${method} ${route}`)), distinct(web.handlers));
});

for (const entry of ROUTE_CASES)
  test(`in Cloudflare mode ${caseName(entry)} uses Neon and never Supabase`, async () => {
    web.state.dataCache.clear();
    const response = await web.call(entry);
    assert.deepEqual(distinct(web.state.data), distinct(entry.onCloudflare ?? entry.calls ?? []));
    assert.deepEqual(web.state.supabase, []);
    assert.deepEqual(distinct(web.state.clients).filter((origin) => origin !== new URL(NEON).origin), []);
    assert.equal(response.status, entry.cloudflareStatus ?? entry.status);
  });

test('an old Supabase e-mail link ends at the sign-in problem page', async () => {
  for (const query of ['token_hash=abc&type=signup', 'code=abc']) {
    const response = await web.call({ route: 'auth/confirm', as: 'visitor', query, status: 307 });
    const target = new URL(response.headers.get('location') ?? '');
    assert.equal(target.origin + target.pathname, 'https://clube.test/auth/auth-code-error');
    assert.deepEqual(web.state.supabase, []);
  }
});

test('the local readiness check asks the Worker, not the Supabase login', async () => {
  const response = await web.call({ route: 'api/health', as: 'visitor', query: 'ready=1', local: true, status: 200 });
  assert.equal(response.status, 200);
  assert.deepEqual(web.state.outside, [`GET ${new URL(CF_API).host}`]);
  assert.deepEqual(web.state.supabase, []);
});

test('without its variable a stored secret is missing, and the log names the variable once', async (t) => {
  const { CRON_SECRET } = process.env;
  t.after(() => Object.assign(process.env, { CRON_SECRET }));
  log.mock.resetCalls();
  assert.equal(await serverSecret('cron_secret'), null);
  assert.deepEqual(lines(), [], 'a wrong cron token is not a missing variable');
  delete process.env.CRON_SECRET;
  assert.equal(await serverSecret('cron_secret'), null);
  assert.equal(await serverSecret('cron_secret'), null);
  assert.equal(lines().length, 1);
  assert.match(lines()[0], /CRON_SECRET/);
  assert.deepEqual(web.state.vault, []);
});

test('a catalog address that still points at Supabase is refused, without printing it', async (t) => {
  const { CATALOG_DATABASE_URL } = process.env;
  t.after(() => Object.assign(process.env, { CATALOG_DATABASE_URL }));
  log.mock.resetCalls();
  assert.equal(await catalogDatabaseUrl(), CATALOG_DATABASE_URL);
  for (const host of ['aws-0-ca-central-1.pooler.supabase.com:6543', 'db.project.supabase.co:5432']) {
    process.env.CATALOG_DATABASE_URL = `postgresql://catalog_web.project:secret@${host}/postgres`;
    assert.equal(await catalogDatabaseUrl(), null);
  }
  assert.equal(lines().length, 1);
  assert.match(lines()[0], /CATALOG_DATABASE_URL/);
  assert.ok(!lines()[0].includes('secret@'));
});

test('while the Worker keys are out of reach every route that needs to know the member answers 503', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 2 * 60 * 60_000 });
  await web.renewSession();
  web.state.keysDown = true;
  const member = ROUTE_CASES.filter(({ as }) => as === 'member');
  assert.ok(member.length > 25);
  for (const entry of member) {
    const response = await web.call(entry);
    assert.equal(response.status, 503, caseName(entry));
    assert.equal(typeof (await response.json()).error, 'string', caseName(entry));
  }
  assert.deepEqual(web.state.supabase, []);
});
