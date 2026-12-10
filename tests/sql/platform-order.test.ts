import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9611);
const db = connect();
const { as, asRoot, attempt, failure, rows, step } = helpers(db, w);

async function order(user: string) {
  await db.query('SAVEPOINT peek');
  await asRoot();
  const result = await rows<{ igdb_platform_id: number; position: number | null }>(
    'SELECT igdb_platform_id, position FROM user_platforms WHERE user_id = $1 ORDER BY position NULLS LAST, name',
    [user],
  );
  await db.query('RELEASE SAVEPOINT peek');
  return result.map(row => [row.igdb_platform_id, row.position]);
}

before(async () => {
  await setup(db, w);
  await db.query(`INSERT INTO user_platforms(user_id, igdb_platform_id, name) VALUES
    ($1, 6, 'PC'), ($1, 48, 'PS4'), ($1, 130, 'Switch'), ($2, 6, 'PC'), ($2, 48, 'PS4')`, [w.U.C, w.U.D]);
});
after(() => teardown(db));

step('a console list keeps its alphabetical order until its owner reorders it', async () => {
  assert.deepEqual(await order(w.U.C), [[6, null], [48, null], [130, null]]);
});

step('the owner sets the order and consoles left out fall to the end', async () => {
  await as('C');
  assert.equal(await failure('reorder_my_platforms($1)', [[130, 6, 48]]), null);
  assert.deepEqual(await order(w.U.C), [[130, 1], [6, 2], [48, 3]]);
  await as('C');
  assert.equal(await failure('reorder_my_platforms($1)', [[48, 130]]), null);
  assert.deepEqual(await order(w.U.C), [[48, 1], [130, 2], [6, null]]);
  assert.deepEqual(await order(w.U.D), [[6, null], [48, null]], 'another member is untouched');
});

step('ids the member does not own are ignored', async () => {
  await as('C');
  assert.equal(await failure('reorder_my_platforms($1)', [[999, 6]]), null);
  assert.deepEqual(await order(w.U.C), [[6, 2], [48, null], [130, null]]);
});

step('invalid orders are refused', async () => {
  await as('C');
  assert.match(await failure('reorder_my_platforms($1)', [[6, 6]]) ?? '', /platform_reorder_invalid/);
  assert.match(await failure('reorder_my_platforms($1::integer[])', [null]) ?? '', /platform_reorder_invalid/);
  assert.match(await failure('reorder_my_platforms($1)', [[6, null]]) ?? '', /platform_reorder_invalid/);
  assert.match(await failure('reorder_my_platforms($1)', [Array.from({ length: 101 }, (_, i) => i + 1)]) ?? '', /platform_reorder_invalid/);
});

step('nobody writes positions directly or for someone else', async () => {
  await as(null);
  assert.match(await failure('reorder_my_platforms($1)', [[6]]) ?? '', /permission denied/);
  await as('D');
  const direct = await attempt('UPDATE user_platforms SET position = 1 WHERE user_id = $1 RETURNING id', [w.U.C]);
  assert.equal(direct.rows.length, 0);
  const own = await attempt('UPDATE user_platforms SET position = 1 WHERE user_id = $1 RETURNING id', [w.U.D]);
  assert.equal(own.rows.length, 0, 'positions change only through reorder_my_platforms');
  assert.deepEqual(await order(w.U.C), [[6, null], [48, null], [130, null]]);
});

step('a position outside the range is refused', async () => {
  await asRoot();
  const bad = await attempt('UPDATE user_platforms SET position = 0 WHERE user_id = $1', [w.U.C]);
  assert.match(bad.error?.message ?? '', /user_platforms_position_range/);
});
