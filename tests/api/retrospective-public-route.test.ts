import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { RetrospectiveYearData } from '@clube-do-jogo/domain';
import { GET } from '../../apps/web/src/app/api/retrospective/[year]/route';

const ENV_KEYS = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'] as const;
const savedEnvironment = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
});

afterEach(() => {
  mock.timers.reset();
  for (const key of ENV_KEYS) {
    if (savedEnvironment[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnvironment[key];
  }
});

function request(year: string) {
  return GET(new Request(`http://localhost/api/retrospective/${year}`), { params: Promise.resolve({ year }) });
}

function freezeClock(iso: string) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) });
}

test('serves the demo year to anonymous visitors without any private field', async () => {
  freezeClock('2026-12-15T12:00:00-03:00');
  const response = await request('2026');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'public, s-maxage=120, stale-while-revalidate=600');

  const data = await response.json() as RetrospectiveYearData;
  assert.equal(data.year, 2026);
  assert.ok(data.stages.length > 0);
  const summaries = Object.values(data.personalByUserId);
  assert.ok(summaries.length > 0);
  for (const summary of summaries) {
    assert.equal(summary.isSelf, false);
    assert.equal(summary.privateNotesCount, null);
    assert.equal(summary.privateRewardsUnlocked, null);
    for (const stage of summary.stages) assert.equal(stage.notesCount, null);
  }
});

test('rejects years that are not four digits between 2020 and 2100', async () => {
  freezeClock('2026-12-15T12:00:00-03:00');
  for (const year of ['abcd', '26', '02026', '2019', '2101']) {
    const response = await request(year);
    assert.equal(response.status, 400, year);
    assert.deepEqual(await response.json(), { error: 'Ano inválido.' });
  }
});

test('stays open through the last second of 31 January 2027 in São Paulo and answers 410 after it', async () => {
  freezeClock('2027-01-31T23:59:59-03:00');
  assert.equal((await request('2026')).status, 200);

  freezeClock('2027-02-01T00:00:01-03:00');
  const response = await request('2026');
  assert.equal(response.status, 410);
  assert.deepEqual(await response.json(), { error: 'A retrospectiva ficou disponível até 31 de janeiro de 2027 e foi encerrada.' });
});

test('answers 503 on a live project without the service role key instead of reading as anon', async () => {
  freezeClock('2026-12-15T12:00:00-03:00');
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://projeto.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_teste';
  const response = await request('2026');
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'Retrospectiva pública indisponível neste ambiente.' });
});
