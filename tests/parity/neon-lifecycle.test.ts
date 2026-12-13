import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import pg from 'pg';
import { issuer, session, URLS, type Person } from './neon-session';

const id = (n: number) => `00000000-0000-4000-c0c0-${String(n).padStart(12, '0')}`;
const person = (n: number, email: string): Person => ({ id: id(n), email, sessionId: randomUUID() });
const keys = await issuer();

type Session = ReturnType<typeof session>;

async function committed<T>(body: (c: Session, client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: URLS.app });
  await client.connect();
  const c = session(client, keys);
  try {
    await c.begin();
    const out = await body(c, client);
    await client.query('COMMIT');
    return out;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

test('a session issued before the deletion cannot recreate, edit or show the deleted account', async () => {
  const G = { H: person(51, 'hard@gmail.com'), K: person(52, 'kept@gmail.com'), T: person(53, 'other@gmail.com'), N: person(54, 'new@gmail.com') };
  const tokens = await committed(async (c) => ({ H: await c.token(G.H), K: await c.token(G.K) }));
  await committed(async (c, client) => {
    await c.asService();
    for (const who of [G.H, G.K, G.T]) await c.call('ensure_profile($1, $2)', [who.id, 'Antes']);
    await c.asOwner();
    await client.query("INSERT INTO role_events(target_user_id, changed_by, previous_role, new_role) VALUES ($1, $2, 'member', 'admin')", [G.T.id, G.K.id]);
    await client.query("INSERT INTO private.explore_cache(cache_key, payload) VALUES ('parity-ghost', $1)", [JSON.stringify({ people: [{ id: G.K.id, name: 'Antes' }] })]);
  });
  await committed(async (c) => {
    for (const [who, jwt] of [[G.H, tokens.H], [G.K, tokens.K]] as const) {
      await c.asJwt(jwt);
      assert.equal(await c.call('session_assured()'), true);
      assert.deepEqual(await c.call('ensure_profile($1)', [who.id]), { id: who.id, created: false });
    }
  });
  await committed(async (c) => {
    await c.asService();
    assert.equal((await c.call<{ outcome: string }>('delete_user_account_data($1)', [G.H.id])).outcome, 'deleted');
    assert.equal((await c.call<{ outcome: string }>('delete_user_account_data($1)', [G.K.id])).outcome, 'anonymized');
  });
  await committed(async (c, client) => {
    await c.asJwt(tokens.H);
    assert.equal(await c.call('session_assured()'), false);
    assert.match((await c.failure('ensure_profile($1, $2)', [G.H.id, 'De volta'])) || '', /Authentication required/);
    await c.asService();
    assert.match((await c.failure('ensure_profile($1)', [G.H.id])) || '', /Account deleted/);
    assert.deepEqual(await c.call('ensure_profile($1, $2)', [G.N.id, 'Primeiro login']), { id: G.N.id, created: true }, 'a first Google login still gets its profile');

    await c.asJwt(tokens.K);
    assert.equal(await c.call('session_assured()'), false);
    assert.equal((await client.query("UPDATE profiles SET name = 'Reativada' WHERE id = $1", [G.K.id])).rowCount, 0);
    assert.match((await c.failure('ensure_profile($1)', [G.K.id])) || '', /Authentication required/);
    await c.asUser(G.T);
    assert.equal(await c.call('public_profile($1)', [G.K.id]), null);
    assert.equal(await c.call('can_view_profile($1)', [G.K.id]), false);
    assert.match((await c.failure('follow_user($1)', [G.K.id])) || '', /follow_not_allowed/);
    await c.asAnon();
    assert.equal(await c.call('public_profile($1)', [G.K.id]), null);

    await c.asOwner();
    assert.deepEqual(await rowsOf(client, 'SELECT id::text AS id, name, deleted_at IS NOT NULL AS deleted FROM profiles WHERE id = ANY ($1) ORDER BY id', [[G.H.id, G.K.id]]),
      [{ id: G.K.id, name: 'Conta excluída', deleted: true }]);
    assert.deepEqual(await rowsOf(client, 'SELECT user_id::text AS id FROM private.deleted_accounts WHERE user_id = ANY ($1) ORDER BY 1', [[G.H.id, G.K.id, G.N.id]]),
      [{ id: G.H.id }, { id: G.K.id }]);
    assert.deepEqual(await rowsOf(client, "SELECT 1 FROM private.explore_cache WHERE cache_key = 'parity-ghost'"), [], 'the deletion empties the explore cache');
  });
});

async function rowsOf(client: pg.Client, sql: string, params: unknown[] = []) {
  return (await client.query(sql, params)).rows;
}

async function orphanableClub(owner: Person, former: Person, slug: string) {
  const id = await committed(async (c) => {
    await c.asUser(owner);
    return c.call<string>('(create_club($1, $2)).id', [slug, slug]);
  });
  const first = await committed(async (c) => {
    await c.asUser(owner);
    return c.call<{ code: string | null; token: string }>('create_club_invite($1)', [id]);
  });
  await committed(async (c) => {
    await c.asUser(former);
    await c.call('redeem_club_invite($1)', [first.code ?? first.token]);
  });
  await committed(async (c) => {
    await c.asUser(owner);
    await c.call("manage_club_member($1, $2, 'admin')", [id, former.id]);
  });
  const invite = await committed(async (c) => {
    await c.asUser(former);
    const created = await c.call<{ code: string | null; token: string }>('create_club_invite($1)', [id]);
    await c.call("manage_club_member($1, $2, 'leave')", [id, former.id]);
    return created;
  });
  return { id, code: invite.code ?? invite.token };
}

test('deleting the last owner and redeeming an invite serialize on the club row, in either order', async () => {
  const R = {
    O1: person(61, 'o1@gmail.com'), X1: person(62, 'x1@gmail.com'), J1: person(63, 'j1@gmail.com'),
    O2: person(64, 'o2@gmail.com'), X2: person(65, 'x2@gmail.com'), J2: person(66, 'j2@gmail.com'),
  };
  await committed(async (c) => {
    await c.asService();
    for (const who of Object.values(R)) await c.call('ensure_profile($1)', [who.id]);
  });
  const one = await orphanableClub(R.O1, R.X1, 'corrida-um');
  const two = await orphanableClub(R.O2, R.X2, 'corrida-dois');
  const [joiner, deleter, observer] = [0, 1, 2].map(() => new pg.Client({ connectionString: URLS.app }));
  await Promise.all([joiner, deleter, observer].map((client) => client.connect()));
  const waitsOn = async (waiter: pg.Client, holder: pg.Client) => {
    for (let i = 0; i < 200; i += 1) {
      const [row] = (await observer.query('SELECT $1 = ANY (pg_blocking_pids($2)) AS blocked', [holder.processID, waiter.processID])).rows;
      if (row.blocked) return true;
      await pause(25);
    }
    return false;
  };
  try {
    const j = session(joiner, keys);
    const d = session(deleter, keys);

    await j.begin();
    await j.asUser(R.J1);
    assert.equal(await j.call("redeem_club_invite($1)->>'joined'", [one.code]), 'true');
    await d.begin();
    await d.asService();
    await deleter.query("SET LOCAL statement_timeout = '10s'");
    const deleting = d.failure('delete_user_account_data($1)', [R.O1.id]);
    assert.equal(await waitsOn(deleter, joiner), true, 'the deletion waits for the uncommitted redemption');
    await joiner.query('COMMIT');
    assert.match((await deleting) || '', /Transfer club ownership before deleting the account: corrida-um/);
    await deleter.query('ROLLBACK');

    await d.begin();
    await d.asService();
    assert.equal((await d.call<{ outcome: string }>('delete_user_account_data($1)', [R.O2.id])).outcome, 'deleted');
    await j.begin();
    await j.asUser(R.J2);
    await joiner.query("SET LOCAL statement_timeout = '10s'");
    const joining = j.call('redeem_club_invite($1)', [two.code]);
    assert.equal(await waitsOn(joiner, deleter), true, 'the redemption waits for the uncommitted deletion');
    await deleter.query('COMMIT');
    assert.equal(await joining, null, 'the club of a deleted sole owner takes nobody in');
    await joiner.query('COMMIT');

    const clubs = await rowsOf(observer, `SELECT c.slug, c.archived_at IS NOT NULL AS archived,
        count(*) FILTER (WHERE m.status = 'active' AND m.role = 'owner')::int AS owners,
        count(*) FILTER (WHERE m.status = 'active')::int AS active
      FROM clubs c LEFT JOIN club_memberships m ON m.club_id = c.id WHERE c.id = ANY ($1)
      GROUP BY c.slug, c.archived_at ORDER BY c.slug`, [[one.id, two.id]]);
    assert.deepEqual(clubs, [
      { slug: 'corrida-dois', archived: true, owners: 0, active: 0 },
      { slug: 'corrida-um', archived: false, owners: 1, active: 2 },
    ]);
  } finally {
    await Promise.all([joiner, deleter, observer].map((client) => client.end()));
  }
});
