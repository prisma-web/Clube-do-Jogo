import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9651);
const db = connect();
const { as, asRoot, step } = helpers(db, w);
const MESSAGES = 2000;
const PLANS_BEFORE_REUSE = 5;

before(async () => {
  await setup(db, w);
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query(
    `INSERT INTO club_comments(club_id, user_id, game_id, club_month, cycle_id, body, created_at)
     SELECT $1, $2, $3, '2026-11', $4, 'Mensagem de teste', now() - n * interval '1 minute' FROM generate_series(1, ${MESSAGES}) n`,
    [w.CLUB, w.U.A, w.GAMES[0], w.CYCLE],
  );
  await db.query('SET LOCAL session_replication_role = origin');
  await db.query('ANALYZE club_comments');
});
after(() => teardown(db));

step('conversation: a page costs the same however many pages the connection has served', async () => {
  await asRoot();
  await as('B');
  const read = async () => {
    const { rows } = await db.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT thread_messages('cycle', '${w.CYCLE}')`);
    const plan = rows[0]['QUERY PLAN'][0].Plan;
    return plan['Shared Hit Blocks'] + plan['Shared Read Blocks'];
  };
  const reads: number[] = [];
  for (let call = 0; call < PLANS_BEFORE_REUSE + 3; call += 1) reads.push(await read());
  assert.ok(reads.at(-1)! <= reads[PLANS_BEFORE_REUSE - 1] * 1.5, `blocks touched by each call: ${reads.join(', ')}`);
});
