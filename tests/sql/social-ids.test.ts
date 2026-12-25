import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9641);
const db = connect();
const { as, asRoot, call, step } = helpers(db, w);
const FOLLOWS = 600;

before(async () => {
  await setup(db, w);
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query(`INSERT INTO user_follows(follower_id, followee_id) SELECT $1, gen_random_uuid() FROM generate_series(1, ${FOLLOWS})`, [w.U.A]);
  await db.query('INSERT INTO user_follows(follower_id, followee_id) VALUES ($1, $2), ($1, $3), ($4, $1), ($5, $1)', [w.U.A, w.U.B, w.U.F, w.U.C, w.U.G]);
  await db.query('INSERT INTO follow_requests(requester_id, target_id) VALUES ($1, $2), ($3, $1)', [w.U.A, w.U.H, w.U.E]);
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2), ($3, $1), ($1, $4)', [w.U.A, w.U.F, w.U.G, w.U.E]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(() => teardown(db));

const known = (ids: string[]) => Object.entries(w.U).flatMap(([key, id]) => (ids.includes(id) ? [key] : []));

async function asMemberWithOwnerRights(key: 'A') {
  await as(key);
  await db.query('RESET ROLE');
}

step('social ids: follows and requests both ways, without anyone blocked on either side', async () => {
  await as('A');
  const ids = await call<string[]>('social_profile_ids()');
  assert.deepEqual(known(ids), ['B', 'C', 'H']);
  assert.equal(ids.length, FOLLOWS + 3);
  await asMemberWithOwnerRights('A');
  const friends = await call<string[]>('private.friend_ids()');
  assert.deepEqual(known(friends), ['B', 'C', 'D']);
  await asRoot();
  assert.deepEqual(await call('social_profile_ids()'), []);
});

step('social ids: the blocks are read once, not once per person followed', async () => {
  await asMemberWithOwnerRights('A');
  await db.query("SET LOCAL track_functions = 'all'");
  const blockReads = async () =>
    Number((await db.query("SELECT coalesce(sum(calls), 0) AS calls FROM pg_stat_xact_user_functions WHERE schemaname = 'private' AND funcname = 'blocked_pair_ids'")).rows[0].calls);
  for (const fn of ['social_profile_ids()', 'private.friend_ids()']) {
    const earlier = await blockReads();
    await call(fn);
    assert.equal((await blockReads()) - earlier, 1, `${fn} for ${FOLLOWS} follows`);
  }
});
