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

const PLAIN = {
  'social_profile_ids()': `SELECT f.followee_id AS id FROM user_follows f WHERE f.follower_id = $1
    UNION SELECT f.follower_id FROM user_follows f WHERE f.followee_id = $1
    UNION SELECT r.target_id FROM follow_requests r WHERE r.requester_id = $1
    UNION SELECT r.requester_id FROM follow_requests r WHERE r.target_id = $1`,
  'private.friend_ids()': `SELECT f.followee_id AS id FROM user_follows f WHERE f.follower_id = $1
    UNION SELECT o.user_id FROM club_memberships m JOIN club_memberships o USING (club_id) WHERE m.user_id = $1 AND m.status = 'active' AND o.status = 'active' AND o.user_id <> $1`,
};

step('social ids: every member of a dense network gets the ids that a plain read of the tables gives', async () => {
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("CREATE TEMP TABLE crowd ON COMMIT DROP AS SELECT n, md5('crowd' || n)::uuid AS id FROM generate_series(1, 60) n");
  const pairs = (salt: string, percent: number) => `FROM crowd a, crowd b WHERE a.n <> b.n AND abs(hashtext(a.n || '${salt}' || b.n)) % 100 < ${percent}`;
  await db.query('INSERT INTO auth.sessions(id, user_id) SELECT id, id FROM crowd');
  await db.query(`INSERT INTO user_follows(follower_id, followee_id) SELECT a.id, b.id ${pairs('follow', 20)}`);
  await db.query(`INSERT INTO follow_requests(requester_id, target_id) SELECT a.id, b.id ${pairs('request', 5)}`);
  await db.query(`INSERT INTO user_blocks(user_id, blocked_user_id) SELECT a.id, b.id ${pairs('block', 10)}`);
  await db.query("INSERT INTO club_memberships(club_id, user_id, status) SELECT CASE WHEN n % 3 = 0 THEN $1 ELSE $2 END::uuid, id, CASE WHEN n % 7 = 0 THEN 'banned' ELSE 'active' END FROM crowd", [w.CLUB, w.OTHER_CLUB]);
  let seen = 0;
  for (const { id } of (await db.query<{ id: string }>('SELECT id FROM crowd')).rows) {
    await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id, role: 'authenticated', session_id: id, aal: 'aal1' })]);
    for (const [fn, plain] of Object.entries(PLAIN)) {
      const expected = await db.query<{ id: string }>(
        `SELECT p.id FROM (${plain}) p WHERE NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = $1 AND b.blocked_user_id = p.id) OR (b.user_id = p.id AND b.blocked_user_id = $1))`,
        [id],
      );
      assert.deepEqual((await call<string[]>(fn)).sort(), expected.rows.map((row) => row.id).sort(), `${fn} for ${id}`);
      seen += expected.rows.length;
    }
  }
  assert.ok(seen > 1000, `${seen} ids compared`);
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
