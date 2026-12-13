import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { connect } from './phase2-helpers';

const club = '00000000-0000-4000-9801-000000000001';
const alpha = '00000000-0000-4000-9801-000000000010';
const beta = '00000000-0000-4000-9801-000000000011';
const gamma = '00000000-0000-4000-9801-000000000012';

const c1 = connect();
const c2 = connect();

before(async () => {
  await c1.connect();
  await c2.connect();
});

after(async () => {
  await c1.query("DELETE FROM public.push_notification_states WHERE state_key LIKE $1", [`ranking-leader:${club}:%`]).catch(() => undefined);
  await Promise.all([c1.end(), c2.end()]);
});

test('concurrent first-of-month leader claims for the same leader notify only once', async () => {
  const month = '2026-11';
  await c1.query('DELETE FROM public.push_notification_states WHERE state_key = $1', [`ranking-leader:${club}:${month}`]);
  await c1.query('BEGIN');
  await c2.query('BEGIN');
  try {
    const first = await c1.query<{ claimed: boolean }>(
      'SELECT public.claim_ranking_leader_notification($1, $2, $3, $4) AS claimed',
      [club, month, alpha, beta],
    );
    const secondPromise = c2.query<{ claimed: boolean }>(
      'SELECT public.claim_ranking_leader_notification($1, $2, $3, $4) AS claimed',
      [club, month, alpha, beta],
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
    await c1.query('COMMIT');
    const second = await secondPromise;
    await c2.query('COMMIT');
    assert.deepEqual([first.rows[0].claimed, second.rows[0].claimed], [true, false]);
    const stored = await c1.query<{ value_uuid: string }>(
      'SELECT value_uuid FROM public.push_notification_states WHERE state_key = $1',
      [`ranking-leader:${club}:${month}`],
    );
    assert.equal(stored.rows[0]?.value_uuid, beta);
  } catch (error) {
    await c1.query('ROLLBACK').catch(() => undefined);
    await c2.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
});

test('concurrent first-of-month claims for different leaders notify both in order and store the winner', async () => {
  const month = '2026-12';
  await c1.query('DELETE FROM public.push_notification_states WHERE state_key = $1', [`ranking-leader:${club}:${month}`]);
  await c1.query('BEGIN');
  await c2.query('BEGIN');
  try {
    const first = await c1.query<{ claimed: boolean }>(
      'SELECT public.claim_ranking_leader_notification($1, $2, $3, $4) AS claimed',
      [club, month, alpha, beta],
    );
    const secondPromise = c2.query<{ claimed: boolean }>(
      'SELECT public.claim_ranking_leader_notification($1, $2, $3, $4) AS claimed',
      [club, month, alpha, gamma],
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
    await c1.query('COMMIT');
    const second = await secondPromise;
    await c2.query('COMMIT');
    assert.deepEqual([first.rows[0].claimed, second.rows[0].claimed], [true, true]);
    const stored = await c1.query<{ value_uuid: string }>(
      'SELECT value_uuid FROM public.push_notification_states WHERE state_key = $1',
      [`ranking-leader:${club}:${month}`],
    );
    assert.equal(stored.rows[0]?.value_uuid, gamma);
  } catch (error) {
    await c1.query('ROLLBACK').catch(() => undefined);
    await c2.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
});

test('claim_ranking_leader_notification keeps execute restricted to service_role', async () => {
  const perms = await c1.query<{ anon: boolean; auth: boolean; svc: boolean }>(`SELECT
    has_function_privilege('anon', 'public.claim_ranking_leader_notification(uuid,text,uuid,uuid)', 'EXECUTE') AS anon,
    has_function_privilege('authenticated', 'public.claim_ranking_leader_notification(uuid,text,uuid,uuid)', 'EXECUTE') AS auth,
    has_function_privilege('service_role', 'public.claim_ranking_leader_notification(uuid,text,uuid,uuid)', 'EXECUTE') AS svc`);
  assert.deepEqual(perms.rows[0], { anon: false, auth: false, svc: true });
});
