import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9801);
const db = connect();
const { as, asRoot, asService, call, resetLimits, rows, step } = helpers(db, w);
const [OLD, WANTED, CHANGED] = w.GAMES;
const DEPLOY = '2 hours';

before(() => setup(db, w));
after(() => teardown(db));

async function repair() {
  const sql = readFileSync(new URL('../../supabase/migrations/20261203230000_shelf_dates.sql', import.meta.url), 'utf8');
  await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
}

async function shelvesFromTheFirstMigration() {
  await asRoot();
  await db.query('DELETE FROM game_statuses');
  await db.query("SELECT set_config('session_replication_role', 'replica', true)");
  for (const person of [w.U.C, w.U.D])
    await db.query(
      `INSERT INTO game_statuses(user_id, game_id, status, created_at, updated_at) VALUES
        ($1, $2, 'playing', '2025-03-01', now() - $5::interval), ($1, $3, 'want', '2025-06-01', now() - $5::interval), ($1, $4, 'finished', '2025-01-01', now())`,
      [person, OLD, WANTED, CHANGED, DEPLOY],
    );
  await db.query("SELECT set_config('session_replication_role', 'origin', true)");
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id = ANY ($1)", [[w.U.C, w.U.D]]);
}

step('shelves filled by the 2.0 migration get their own dates back and stop looking like news', async () => {
  await shelvesFromTheFirstMigration();
  const trending = async () => {
    await asService();
    const found = (await call<Array<{ game_id: string; people: number }>>('trending_signals(30, 7)'))
      .filter((item) => item.people > 0 && w.GAMES.includes(item.game_id)).map((item) => item.game_id).sort();
    await asRoot();
    return found;
  };
  assert.deepEqual(await trending(), [OLD, WANTED, CHANGED].sort(), 'before: years-old shelves count as this month');
  await repair();
  assert.deepEqual(await trending(), [CHANGED], 'after: only what changed since');
  const dates = await rows<{ game_id: string; day: string }>(
    "SELECT game_id, to_char(updated_at, 'YYYY-MM-DD') AS day FROM game_statuses WHERE user_id = $1 AND game_id <> $2 ORDER BY day", [w.U.C, CHANGED]);
  assert.deepEqual(dates, [{ game_id: OLD, day: '2025-03-01' }, { game_id: WANTED, day: '2025-06-01' }]);
  await as('A');
  assert.deepEqual((await call<{ playing: unknown[] }>('explore_friends()')).playing, [], 'nobody is playing it now');
});

step('running it again changes nothing, and new changes are dated as before', async () => {
  await shelvesFromTheFirstMigration();
  await repair();
  const all = () => rows('SELECT user_id, game_id, updated_at FROM game_statuses ORDER BY 1, 2');
  const once = await all();
  await repair();
  assert.deepEqual(await all(), once);
  await as('C');
  await resetLimits();
  const [row] = await rows<{ fresh: boolean }>("UPDATE game_statuses SET status = 'paused' WHERE game_id = $1 AND user_id = $2 RETURNING updated_at = now() AS fresh", [OLD, w.U.C]);
  assert.equal(row.fresh, true);
});
