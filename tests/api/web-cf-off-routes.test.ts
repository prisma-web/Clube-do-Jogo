import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { caseName, distinct, openWebRoutes, ROUTE_CASES } from '../fixtures/web-routes';

mock.method(console, 'error', () => undefined);
const web = await openWebRoutes('supabase');

test('every route handler has a case', () => {
  assert.deepEqual(distinct(ROUTE_CASES.map(({ method = 'GET', route }) => `${method} ${route}`)), distinct(web.handlers));
});

for (const entry of ROUTE_CASES)
  test(`without Cloudflare ${caseName(entry)} still reads Supabase`, async () => {
    web.state.dataCache.clear();
    const response = await web.call(entry);
    assert.deepEqual(distinct(web.state.data), distinct(entry.calls ?? []));
    assert.equal(response.status, entry.status);
  });

test('without Cloudflare the stored secrets still come from the Supabase Vault', () => {
  assert.deepEqual(distinct(web.state.vault), ['catalog_database_url', 'cron_secret']);
  assert.deepEqual(web.state.catalogUrls, ['postgresql://catalog_web:secret@db.project.supabase.co/cgdb']);
});
