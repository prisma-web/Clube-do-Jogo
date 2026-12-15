import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import pg from 'pg';
import { queueMemberPushes } from '../../apps/cf-api/src/push/member-pushes';
import { upsertSubscription } from '../../apps/cf-api/src/push/store';
import type { Postgrest } from '../../apps/cf-api/src/realtime/postgrest';
import { createD1 } from '../../apps/cf-api/test/harness';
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

type Card = { id?: string; user?: { id: string } };
const idsOf = (cards: Card[] | null | undefined) => (cards ?? []).map((card) => card.user?.id ?? card.id);

async function softDeleteAsTheCopyDoes(client: pg.Client, who: Person) {
  await client.query('SET LOCAL session_replication_role = replica');
  await client.query("UPDATE profiles SET deleted_at = now() - interval '1 day' WHERE id = $1", [who.id]);
  await client.query("INSERT INTO private.deleted_accounts(user_id, deleted_at) VALUES ($1, now() - interval '1 day')", [who.id]);
  await client.query('SET LOCAL session_replication_role = origin');
}

test('soft-deleted and anonymized accounts never surface in search, explore, clubs, follows or direct reads', async () => {
  const P = { V: person(71, 'vera@gmail.com'), S: person(72, 'sumida@gmail.com'), Z: person(73, 'zeca@gmail.com'), L: person(74, 'lia@gmail.com') };
  const names = { V: 'Vera Viewer', S: 'Sumida Soft', Z: 'Zeca Zerado', L: 'Lia Live' } as const;
  const games = [id(771), id(772), id(773)];
  await committed(async (c, client) => {
    await c.asService();
    for (const key of ['V', 'S', 'Z', 'L'] as const) await c.call('ensure_profile($1, $2)', [P[key].id, names[key]]);
    await c.asOwner();
    for (const [n, game] of games.entries()) await client.query('INSERT INTO games(id, title) VALUES ($1, $2)', [game, `Jogo visível ${n}`]);
  });
  const clubId = await committed(async (c) => {
    await c.asUser(P.V);
    return c.call<string>('(create_club($1, $2)).id', ['Clube Visível', 'clube-visivel']);
  });
  const invite = await committed(async (c) => {
    await c.asUser(P.V);
    return c.call<{ code: string | null; token: string }>('create_club_invite($1)', [clubId]);
  });
  for (const who of [P.S, P.Z, P.L]) {
    await committed(async (c) => {
      await c.asUser(who);
      await c.call('redeem_club_invite($1)', [invite.code ?? invite.token]);
    });
  }
  await committed(async (c, client) => {
    await c.asOwner();
    for (const [follower, followee] of [[P.S, P.V], [P.V, P.S], [P.Z, P.V], [P.V, P.Z], [P.L, P.V]]) {
      await client.query('INSERT INTO user_follows(follower_id, followee_id) VALUES ($1, $2)', [follower.id, followee.id]);
    }
    for (const [n, who] of [P.S, P.Z, P.L].entries()) {
      await client.query(`INSERT INTO game_logs(user_id, game_id, visibility, status_after, review)
        VALUES ($1, $2, 'public', 'playing', $3)`, [who.id, games[n], `Uma resenha pública e longa o bastante de ${who.email}.`]);
      const list = (await client.query("INSERT INTO game_lists(owner_id, title, visibility) VALUES ($1, $2, 'public') RETURNING id", [who.id, `Lista de ${who.email}`])).rows[0].id;
      for (const [place, game] of games.entries()) await client.query('INSERT INTO game_list_items(list_id, game_id, position) VALUES ($1, $2, $3)', [list, game, place + 1]);
    }
    await client.query("INSERT INTO role_events(target_user_id, changed_by, previous_role, new_role) VALUES ($1, $2, 'member', 'admin')", [P.L.id, P.Z.id]);
  });
  await committed(async (c) => {
    await c.asService();
    assert.equal((await c.call<{ outcome: string }>('delete_user_account_data($1)', [P.Z.id])).outcome, 'anonymized');
  });
  await committed(async (_c, client) => {
    await softDeleteAsTheCopyDoes(client, P.S);
    await client.query('DELETE FROM private.explore_cache');
  });

  const gone = [P.S.id, P.Z.id];
  const hidden = (label: string, ids: Array<string | undefined>) =>
    assert.deepEqual(ids.filter((value) => value && gone.includes(value)), [], `${label} shows a deleted account`);
  await committed(async (c, client) => {
    for (const viewer of ['V', 'anon'] as const) {
      if (viewer === 'V') await c.asUser(P.V);
      else await c.asAnon();
      for (const sort of ['active', 'name', 'suggested']) {
        for (const search of [null, 'Sumida', 'Zeca', 'Conta']) {
          await c.resetLimits();
          hidden(`${viewer} search_people(${search}, ${sort})`, idsOf((await c.call<{ items: Card[] }>('search_people($1, $2)', [search, sort])).items));
        }
      }
      await c.resetLimits();
      assert.deepEqual(idsOf((await c.call<{ items: Card[] }>('search_people($1)', ['Lia'])).items), [P.L.id], `${viewer} still finds a live member`);
      await c.resetLimits();
      const home = await c.call<{ reviews: Card[]; lists: Card[]; people: Card[] }>('explore_home()');
      for (const part of ['reviews', 'lists', 'people'] as const) hidden(`${viewer} explore_home ${part}`, idsOf(home[part]));
      assert.ok(idsOf(home.reviews).includes(P.L.id) && idsOf(home.lists).includes(P.L.id), `${viewer} explore_home still shows live reviews and lists`);
    }

    await c.asUser(P.V);
    await c.resetLimits();
    const friends = await c.call<{ friends: number; playing: Card[]; activity: Card[]; lists: Card[] }>('explore_friends()');
    assert.equal(friends.friends, 1, 'only the live member counts as a friend');
    for (const part of ['playing', 'activity', 'lists'] as const) hidden(`explore_friends ${part}`, idsOf(friends[part]));
    assert.ok(idsOf(friends.activity).includes(P.L.id));
    const members = await c.rows<{ user_id: string }>('SELECT user_id::text FROM club_member_list($1, true) ORDER BY user_id', [clubId]);
    assert.deepEqual(members.map((m) => m.user_id), [P.V.id, P.L.id].sort());
    const cards = await c.call<Array<{ members: number; people: Card[] }>>('my_club_cards()');
    assert.deepEqual([cards[0].members, idsOf(cards[0].people).sort()], [2, [P.V.id, P.L.id].sort()]);
    hidden('follow_suggestions', idsOf(await c.call<Card[]>('follow_suggestions()')));
    assert.deepEqual(await c.call('follow_counts($1)', [P.V.id]), { followers: 1, following: 0 });
    for (const who of gone) assert.equal(await c.call('follow_counts($1)', [who]), null);
    const followers = await c.call<{ people: Card[]; total: number }>("profile_follows($1, 'followers')", [P.V.id]);
    assert.deepEqual([idsOf(followers.people), followers.total], [[P.L.id], 1]);
    const following = await c.call<{ people: Card[]; total: number }>("profile_follows($1, 'following')", [P.V.id]);
    assert.deepEqual([idsOf(following.people), following.total], [[], 0]);
    for (const table of ['profiles WHERE id', 'game_logs WHERE user_id', 'game_lists WHERE owner_id', 'club_memberships WHERE user_id', 'user_follows WHERE follower_id']) {
      assert.deepEqual(await c.rows(`SELECT 1 FROM ${table} = ANY ($1)`, [gone]), [], `SELECT ${table} reads a deleted account`);
    }
    assert.equal((await c.rows('SELECT 1 FROM game_logs WHERE user_id = $1', [P.L.id])).length, 1);
    assert.match((await c.failure('(SELECT email FROM profiles WHERE id = $1)', [P.S.id])) || '', /permission denied/);
    await c.asAnon();
    assert.match((await c.failure('(SELECT email FROM profiles WHERE id = $1)', [P.S.id])) || '', /permission denied/);
    await c.asOwner();
    assert.deepEqual((await client.query('SELECT name, email FROM profiles WHERE id = $1', [P.Z.id])).rows, [{ name: 'Conta excluída', email: null }]);
  });
});

async function inviteHash(owner: Person, slug: string) {
  const clubId = await committed(async (c) => {
    await c.asUser(owner);
    return c.call<string>('(create_club($1, $2)).id', [slug, slug]);
  });
  const invite = await committed(async (c) => {
    await c.asUser(owner);
    return c.call<{ code: string | null; token: string }>('create_club_invite($1)', [clubId]);
  });
  return { clubId, hash: createHash('sha256').update(invite.token).digest('hex') };
}

async function withClients<T>(count: number, body: (clients: pg.Client[], waitsOn: (waiter: pg.Client, holder: pg.Client) => Promise<boolean>) => Promise<T>) {
  const clients = Array.from({ length: count + 1 }, () => new pg.Client({ connectionString: URLS.app }));
  await Promise.all(clients.map((client) => client.connect()));
  const observer = clients[count];
  const waitsOn = async (waiter: pg.Client, holder: pg.Client) => {
    for (let i = 0; i < 200; i += 1) {
      const [row] = (await observer.query('SELECT $1 = ANY (pg_blocking_pids($2)) AS blocked', [holder.processID, waiter.processID])).rows;
      if (row.blocked) return true;
      await pause(25);
    }
    return false;
  };
  try {
    return await body(clients.slice(0, count), waitsOn);
  } finally {
    await Promise.all(clients.map((client) => client.end()));
  }
}

async function whileDeletionIsOpen(victim: Person, write: (w: Session, client: pg.Client) => Promise<string | null>, waits = true) {
  return withClients(2, async ([deleter, writer], waitsOn) => {
    const d = session(deleter, keys);
    const w = session(writer, keys);
    await d.begin();
    await d.asService();
    const outcome = (await d.call<{ outcome: string }>('delete_user_account_data($1)', [victim.id])).outcome;
    await w.begin();
    await writer.query("SET LOCAL statement_timeout = '10s'");
    const writing = waits ? write(w, writer) : Promise.resolve(await write(w, writer));
    if (waits) assert.equal(await waitsOn(writer, deleter), true, 'the write waits for the uncommitted deletion');
    await deleter.query('COMMIT');
    const failure = await writing;
    await writer.query('ROLLBACK');
    return { outcome, failure };
  });
}

test('writes that start while the deletion is open fail and leave nothing behind', async () => {
  const W = {
    A: person(81, 'a@gmail.com'), N: person(82, 'n@gmail.com'), U: person(83, 'u@gmail.com'), G: person(84, 'g@gmail.com'),
    O3: person(85, 'o3@gmail.com'), J3: person(86, 'j3@gmail.com'), O4: person(87, 'o4@gmail.com'), J4: person(88, 'j4@gmail.com'),
    T: person(89, 't@gmail.com'), O5: person(90, 'o5@gmail.com'), J5: person(91, 'j5@gmail.com'),
  };
  const game = id(881);
  await committed(async (c, client) => {
    await c.asService();
    for (const who of Object.values(W).filter((who) => who !== W.N)) await c.call('ensure_profile($1, $2)', [who.id, 'Antes']);
    await c.asOwner();
    await client.query('INSERT INTO games(id, title) VALUES ($1, $2)', [game, 'Jogo da corrida']);
    for (const who of [W.A, W.U, W.G, W.T]) {
      await client.query("INSERT INTO role_events(target_user_id, changed_by, previous_role, new_role) VALUES ($1, $1, 'member', 'admin')", [who.id]);
    }
  });
  const three = await inviteHash(W.O3, 'corrida-tres');
  const four = await inviteHash(W.O4, 'corrida-quatro');
  const five = await inviteHash(W.O5, 'corrida-cinco');
  const logs = async (who: Person) => Number((await committed(async (_c, client) =>
    (await client.query('SELECT count(*) AS n FROM game_logs WHERE user_id = $1', [who.id])).rows[0].n)));

  const absent = await whileDeletionIsOpen(W.N, async (w) => {
    await w.asService();
    return w.failure('ensure_profile($1, $2)', [W.N.id, 'Primeiro login']);
  });
  assert.deepEqual([absent.outcome, absent.failure], ['absent', 'Account deleted']);

  const own = await whileDeletionIsOpen(W.A, async (w) => {
    await w.asUser(W.A);
    return w.failure('ensure_profile($1)', [W.A.id]);
  });
  assert.deepEqual([own.outcome, own.failure], ['anonymized', 'Account deleted']);

  const renamed = await whileDeletionIsOpen(W.U, async (w) => {
    await w.asUser(W.U);
    const { error } = await w.attempt("UPDATE profiles SET name = 'Revivida', bio = 'de volta' WHERE id = $1", [W.U.id]);
    return error ? error.message : null;
  });
  assert.deepEqual([renamed.outcome, renamed.failure], ['anonymized', 'Account deleted']);

  const logged = await whileDeletionIsOpen(W.G, async (w) => {
    await w.asUser(W.G);
    const { error } = await w.attempt("INSERT INTO game_logs(game_id, visibility, status_after) VALUES ($1, 'public', 'playing')", [game]);
    return error ? error.message : null;
  }, false);
  assert.deepEqual([logged.outcome, logged.failure], ['anonymized', 'Account deletion in progress']);

  const joined = await whileDeletionIsOpen(W.O3, async (w) => {
    await w.asUser(W.J3);
    return w.failure('accept_club_invite($1)', [three.hash]);
  });
  assert.deepEqual([joined.outcome, joined.failure], ['deleted', 'Unavailable club']);
  const outcome = await whileDeletionIsOpen(W.O4, async (w) => {
    await w.asUser(W.J4);
    return w.failure('accept_club_invite_outcome($1)', [four.hash]);
  });
  assert.deepEqual([outcome.outcome, outcome.failure], ['deleted', 'Unavailable club']);

  await withClients(2, async ([writer, deleter], waitsOn) => {
    const w = session(writer, keys);
    const d = session(deleter, keys);
    await w.begin();
    await w.asUser(W.T);
    await writer.query("INSERT INTO game_logs(game_id, visibility, status_after) VALUES ($1, 'public', 'playing')", [game]);
    await d.begin();
    await d.asService();
    await deleter.query("SET LOCAL statement_timeout = '10s'");
    const deleting = d.call<{ outcome: string }>('delete_user_account_data($1)', [W.T.id]);
    assert.equal(await waitsOn(deleter, writer), true, 'the deletion waits for the uncommitted diary write');
    await writer.query('COMMIT');
    assert.equal((await deleting).outcome, 'anonymized');
    await deleter.query('COMMIT');

    await w.begin();
    await w.asUser(W.J5);
    assert.deepEqual(await w.call('accept_club_invite_outcome($1)', [five.hash]), { club_id: five.clubId, changed: true });
    await d.begin();
    await d.asService();
    await deleter.query("SET LOCAL statement_timeout = '10s'");
    const refusing = d.failure('delete_user_account_data($1)', [W.O5.id]);
    assert.equal(await waitsOn(deleter, writer), true, 'the deletion waits for the uncommitted join');
    await writer.query('COMMIT');
    assert.match((await refusing) || '', /Transfer club ownership before deleting the account: corrida-cinco/);
    await deleter.query('ROLLBACK');
  });

  await committed(async (_c, client) => {
    const people = await rowsOf(client, `SELECT id::text AS id, name, bio, deleted_at IS NOT NULL AS deleted FROM profiles WHERE id = ANY ($1) ORDER BY id`,
      [[W.A.id, W.N.id, W.U.id, W.G.id]]);
    assert.deepEqual(people, [W.A, W.U, W.G].map((who) => ({ id: who.id, name: 'Conta excluída', bio: null, deleted: true })),
      'no deleted profile is revived or renamed, and the absent one is never created');
    for (const who of [W.G, W.A, W.U]) assert.equal(await logs(who), 0);
    const clubs = await rowsOf(client, `SELECT c.slug, c.archived_at IS NOT NULL AS archived,
        count(*) FILTER (WHERE m.status = 'active' AND m.role = 'owner')::int AS owners,
        count(*) FILTER (WHERE m.status = 'active')::int AS active
      FROM clubs c LEFT JOIN club_memberships m ON m.club_id = c.id WHERE c.id = ANY ($1)
      GROUP BY c.slug, c.archived_at ORDER BY c.slug`, [[three.clubId, four.clubId, five.clubId]]);
    assert.deepEqual(clubs, [
      { slug: 'corrida-cinco', archived: false, owners: 1, active: 2 },
      { slug: 'corrida-quatro', archived: true, owners: 0, active: 0 },
      { slug: 'corrida-tres', archived: true, owners: 0, active: 0 },
    ]);
    assert.equal(await logs(W.T), 0, 'the write that finished first is removed by the deletion');
  });
});

async function rolledBack<T>(body: (c: Session, client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: URLS.app });
  await client.connect();
  const c = session(client, keys);
  try {
    await c.begin();
    return await body(c, client);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
}

async function soloClub(owner: Person, slug: string) {
  return committed(async (c) => {
    await c.asUser(owner);
    return c.call<string>('(create_club($1, $2)).id', [slug, slug]);
  });
}

async function join(club: string, owner: Person, members: Person[]) {
  const invite = await committed(async (c) => {
    await c.asUser(owner);
    return c.call<{ code: string | null; token: string }>('create_club_invite($1)', [club]);
  });
  for (const who of members) {
    await committed(async (c) => {
      await c.asUser(who);
      await c.call('redeem_club_invite($1)', [invite.code ?? invite.token]);
    });
  }
  return invite.token;
}

const clubState = (client: pg.Client, ids: string[]) => rowsOf(client, `SELECT c.slug, c.archived_at IS NOT NULL AS archived,
    count(*) FILTER (WHERE m.status = 'active')::int AS active
  FROM clubs c LEFT JOIN club_memberships m ON m.club_id = c.id WHERE c.id = ANY ($1)
  GROUP BY c.slug, c.archived_at ORDER BY c.slug`, [ids]);

test('an owner deletes the account when the club is archived or its only other member is a deleted account', async () => {
  const O = { A: person(101, 'arquiva@gmail.com'), X: person(102, 'fica@gmail.com'), B: person(103, 'dono@gmail.com'), S: person(104, 'sumiu@gmail.com') };
  await committed(async (c) => {
    await c.asService();
    for (const who of Object.values(O)) await c.call('ensure_profile($1)', [who.id]);
  });
  const archived = await soloClub(O.A, 'arquivado-cheio');
  await join(archived, O.A, [O.X]);
  await committed(async (c) => {
    await c.asUser(O.A);
    await c.call('archive_club($1)', [archived]);
  });
  const ghosted = await soloClub(O.B, 'so-com-fantasma');
  await join(ghosted, O.B, [O.S]);
  await committed(async (_c, client) => softDeleteAsTheCopyDoes(client, O.S));

  await committed(async (c) => {
    await c.asService();
    assert.equal((await c.call<{ outcome: string }>('delete_user_account_data($1)', [O.A.id])).outcome, 'deleted');
    assert.equal((await c.call<{ outcome: string }>('delete_user_account_data($1)', [O.B.id])).outcome, 'deleted');
  });
  await committed(async (_c, client) => {
    assert.deepEqual(await clubState(client, [archived, ghosted]), [
      { slug: 'arquivado-cheio', archived: true, active: 1 },
      { slug: 'so-com-fantasma', archived: true, active: 1 },
    ]);
  });
});

test('deleting the creator of a custom game keeps the game, and no session can clear a creator itself', async () => {
  const C = { H: person(111, 'cria@gmail.com'), K: person(112, 'guarda@gmail.com'), T: person(113, 'tenta@gmail.com') };
  await committed(async (c, client) => {
    await c.asService();
    for (const who of Object.values(C)) await c.call('ensure_profile($1)', [who.id]);
    await c.asOwner();
    await client.query("INSERT INTO role_events(target_user_id, changed_by, previous_role, new_role) VALUES ($1, $1, 'member', 'admin')", [C.K.id]);
  });
  const games: Record<string, string> = {};
  for (const [key, who] of Object.entries(C)) {
    const club = await soloClub(who, `custom-${key.toLowerCase()}`);
    games[key] = await committed(async (c) => {
      await c.asUser(who);
      await c.resetLimits();
      return c.call<string>('(create_custom_game($1, $2)).id', [club, `Jogo próprio ${key}`]);
    });
  }
  await committed(async (c) => {
    await c.asService();
    assert.equal((await c.call<{ outcome: string }>('delete_user_account_data($1)', [C.H.id])).outcome, 'deleted');
    assert.equal((await c.call<{ outcome: string }>('delete_user_account_data($1)', [C.K.id])).outcome, 'anonymized');
  });
  await committed(async (_c, client) => {
    const kept = await rowsOf(client, 'SELECT title, created_by::text AS created_by, custom_club_id IS NOT NULL AS custom FROM games WHERE id = ANY ($1) ORDER BY title', [Object.values(games)]);
    assert.deepEqual(kept, [
      { title: 'Jogo próprio H', created_by: null, custom: true },
      { title: 'Jogo próprio K', created_by: null, custom: true },
      { title: 'Jogo próprio T', created_by: C.T.id, custom: true },
    ]);
  });
  await rolledBack(async (c, client) => {
    await client.query('GRANT UPDATE ON games TO authenticated');
    await client.query('CREATE POLICY parity_update ON games FOR UPDATE TO authenticated USING (true)');
    await c.asUser(C.T);
    await client.query("SELECT set_config('clube.account_deletion', 'on', true)");
    const { error } = await c.attempt('UPDATE games SET created_by = NULL WHERE id = $1', [games.T]);
    assert.deepEqual([error?.code, error?.message], ['42501', 'custom_game_scope']);
  });
});

test('an invite sent by a deleted account shows no inviter name or picture', async () => {
  const I = { O: person(121, 'dona@gmail.com'), N: person(122, 'nina@gmail.com'), V: person(123, 'visita@gmail.com') };
  await committed(async (c) => {
    await c.asService();
    for (const [key, who] of Object.entries(I)) await c.call('ensure_profile($1, $2, $3)', [who.id, `Pessoa ${key}`, `https://cdn.test/${key}.png`]);
  });
  const club = await soloClub(I.O, 'convite-fantasma');
  await join(club, I.O, [I.N]);
  const token = await committed(async (c) => {
    await c.asUser(I.O);
    await c.call("manage_club_member($1, $2, 'admin')", [club, I.N.id]);
    await c.asUser(I.N);
    return (await c.call<{ token: string }>('create_club_invite($1)', [club])).token;
  });
  await committed(async (_c, client) => softDeleteAsTheCopyDoes(client, I.N));

  await committed(async (c, client) => {
    for (const viewer of ['anon', 'V'] as const) {
      if (viewer === 'anon') await c.asAnon();
      else await c.asUser(I.V);
      await c.resetLimits();
      const preview = await c.call<{ inviter: unknown; club: { slug: string } }>('preview_club_invite($1)', [token]);
      assert.deepEqual([preview.club.slug, preview.inviter], ['convite-fantasma', null], `${viewer} sees the deleted inviter`);
    }
    await c.asUser(I.O);
    const invites = await c.call<Array<{ invited_by: { id: string; name: string; avatar_url: string | null; avatar_crop: unknown } }>>('list_club_invites($1, true)', [club]);
    const sent = invites.filter((invite) => invite.invited_by.id === I.N.id);
    assert.equal(sent.length, 1);
    assert.deepEqual([sent[0].invited_by.name, sent[0].invited_by.avatar_url, sent[0].invited_by.avatar_crop], ['Membro', null, null]);
    await c.asOwner();
    assert.deepEqual(await c.call('private.person_card($1)', [I.N.id]), { id: I.N.id, name: 'Conta excluída', avatar_url: null, avatar_crop: null });
    assert.deepEqual((await client.query('SELECT name FROM profiles WHERE id = $1', [I.N.id])).rows, [{ name: 'Pessoa N' }], 'the copy keeps the soft-deleted data');
  });
});

test('a session that is not assured reads and writes as nobody, with or without a JWK', async () => {
  const F = { V: person(131, 'vota@gmail.com'), L: person(132, 'tranca@gmail.com'), S: person(133, 'saiu@gmail.com') };
  const game = id(1301);
  const month = '2026-12';
  await committed(async (c, client) => {
    await c.asService();
    for (const who of Object.values(F)) await c.call('ensure_profile($1)', [who.id]);
    await c.asOwner();
    await client.query('INSERT INTO games(id, title) VALUES ($1, $2)', [game, 'Jogo da urna']);
    await client.query("INSERT INTO account_preferences(user_id, profile_locked, library_visibility) VALUES ($1, true, 'club_members')", [F.L.id]);
    await client.query("UPDATE user_roles SET role = 'admin' WHERE user_id = $1", [F.L.id]);
  });
  const club = await soloClub(F.V, 'urna-trancada');
  const token = await join(club, F.V, [F.L, F.S]);
  await committed(async (c, client) => {
    await c.asOwner();
    await client.query(`INSERT INTO club_cycles(club_id, month, game_id, status, started_at, ends_at)
      VALUES ($1, '2026-11', $2, 'active', now() - interval '10 days', now() + interval '20 days')`, [club, game]);
    for (const who of [F.L, F.S]) {
      await c.asUser(who);
      await c.resetLimits();
      assert.equal((await c.call<{ my_choice: string }>("cast_vote($1, $2, $3, 'would_play')", [club, month, game])).my_choice, 'would_play');
    }
    await c.asUser(F.L);
    assert.deepEqual(await c.call('ARRAY[can_view_profile($1), can_read_library($1)]', [F.L.id]), [true, true], 'the assured owner reads its own locked profile');
  });
  const stale = await committed(async (c) => c.token(F.S));
  await committed(async (_c, client) => softDeleteAsTheCopyDoes(client, F.S));
  await committed(async (c) => c.resetLimits());

  const forged = new pg.Client({ connectionString: URLS.app });
  await forged.connect();
  const f = session(forged, keys);
  try {
    await forged.query('BEGIN');
    await forged.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: F.L.id, sid: 'forjada', role: 'authenticated', email: F.L.email })]);
    await forged.query('SET LOCAL ROLE authenticated');
    assert.deepEqual(await f.call('ARRAY[auth_compat.uid()::text, auth_compat.role(), session_assured()::text]'), [null, 'anon', 'false'],
      'a direct login never reads its own request.jwt.claims as a session');
    for (const choice of [null, 'would_play']) {
      assert.match((await f.failure('cast_vote($1, $2, $3, $4)', [club, month, game, choice])) || '', /Authentication required/);
    }
    for (const ids of ['visible_profile_ids()', 'readable_library_user_ids()', 'my_club_ids()', 'my_followee_ids()']) {
      assert.deepEqual(await f.call(ids), [], ids);
    }
    assert.equal(await f.call("public_profile($1)->'can_view'", [F.L.id]), false);
    assert.equal(await f.call('can_view_profile($1)', [F.L.id]), false);
    assert.equal(await f.call('can_read_library($1) IS TRUE', [F.L.id]), false);
    assert.equal(await f.call("preview_club_invite($1)->'membership'", [token]), null);
    assert.equal(await f.call("consume_request_limit('catalog')"), false);
    assert.equal(await f.call('is_admin()'), false, 'a forged admin sub is no admin');
    assert.match((await f.failure("create_club('Clube forjado', 'clube-forjado')")) || '', /Authentication required/);
  } finally {
    await forged.query('ROLLBACK');
    await forged.end();
  }
  await committed(async (_c, client) => {
    assert.deepEqual(await rowsOf(client, 'SELECT 1 FROM request_limits WHERE actor = $1', [F.L.id]), [], 'the forged session burns no quota of the person it names');
  });

  await committed(async (c) => {
    await c.asJwt(stale);
    assert.equal(await c.call('session_assured()'), false);
    assert.match((await c.failure('cast_vote($1, $2, $3, NULL)', [club, month, game])) || '', /Authentication required/);
    assert.deepEqual(await c.call('visible_profile_ids()'), []);
    assert.equal(await c.call("preview_club_invite($1)->'membership'", [token]), null);
  });
});

test('a write racing the deletion never deadlocks: it fails at once and the deletion goes through', async () => {
  const E = { T: person(141, 'lista@gmail.com'), Q: person(142, 'diario@gmail.com') };
  const game = id(1401);
  await committed(async (c, client) => {
    await c.asService();
    for (const who of Object.values(E)) await c.call('ensure_profile($1)', [who.id]);
    await c.asOwner();
    await client.query('INSERT INTO games(id, title) VALUES ($1, $2)', [game, 'Jogo travado']);
    await client.query("INSERT INTO game_lists(owner_id, title, visibility) VALUES ($1, 'Minha lista', 'public')", [E.T.id]);
    await client.query("INSERT INTO game_logs(user_id, game_id, visibility, status_after) VALUES ($1, $2, 'public', 'playing')", [E.Q.id, game]);
  });
  const race = async (victim: Person, lock: string, write: (w: Session) => Promise<pg.DatabaseError | null>) =>
    withClients(2, async ([writer, deleter], waitsOn) => {
      const w = session(writer, keys);
      const d = session(deleter, keys);
      await w.begin();
      await w.asUser(victim);
      await w.resetLimits();
      await writer.query("SET LOCAL statement_timeout = '10s'");
      assert.equal((await writer.query(lock, [victim.id])).rowCount, 1);
      await d.begin();
      await d.asService();
      await deleter.query("SET LOCAL statement_timeout = '10s'");
      const deleting = d.attempt<{ value: { outcome: string } }>('SELECT delete_user_account_data($1) AS value', [victim.id]);
      assert.equal(await waitsOn(deleter, writer), true, 'the deletion waits for the row the session locked');
      const failure = await write(w);
      await writer.query('ROLLBACK');
      const deleted = await deleting;
      await deleter.query('COMMIT');
      return { write: failure?.code, deletion: deleted.error?.code ?? deleted.rows[0].value.outcome };
    });

  assert.deepEqual(await race(E.T, 'SELECT id FROM game_lists WHERE owner_id = $1 FOR UPDATE', async (w) =>
    (await w.attempt("UPDATE game_lists SET title = 'Renomeada' WHERE owner_id = auth_compat.uid()")).error), { write: '42501', deletion: 'deleted' });
  assert.deepEqual(await race(E.Q, 'SELECT id FROM game_logs WHERE user_id = $1 FOR UPDATE', async (w) =>
    (await w.attempt('SELECT save_registro($1, $2, $3)', [game, JSON.stringify({ id: randomUUID(), status_after: 'finished', finished_on: '2026-12-02', finished_precision: 'day', visibility: 'public' }), null])).error),
  { write: '42501', deletion: 'deleted' });
  await committed(async (_c, client) => {
    assert.deepEqual(await rowsOf(client, 'SELECT id FROM profiles WHERE id = ANY ($1)', [[E.T.id, E.Q.id]]), []);
  });
});

test('while a deletion is open, the account cannot touch tables that do not point at profiles', async () => {
  const P = { V: person(151, 'admin@gmail.com'), W: person(152, 'outro@gmail.com') };
  const game = id(1501);
  await committed(async (c, client) => {
    await c.asService();
    for (const who of Object.values(P)) await c.call('ensure_profile($1)', [who.id]);
    await c.asOwner();
    await client.query('INSERT INTO games(id, title) VALUES ($1, $2)', [game, 'Jogo comentado']);
    await client.query("INSERT INTO user_roles(user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'", [P.V.id]);
  });
  const club = await soloClub(P.W, 'clube-do-outro');
  await join(club, P.W, [P.V]);
  const comment = await committed(async (c, client) => {
    await c.asUser(P.W);
    await c.call("manage_club_member($1, $2, 'admin')", [club, P.V.id]);
    await c.asOwner();
    await client.query(`INSERT INTO club_cycles(club_id, month, game_id, status, started_at, ends_at)
      VALUES ($1, '2026-12', $2, 'active', now() - interval '10 days', now() + interval '20 days')`, [club, game]);
    await c.asUser(P.W);
    await c.resetLimits();
    return (await client.query("INSERT INTO club_comments(club_id, user_id, game_id, club_month, body) VALUES ($1, auth_compat.uid(), $2, '2026-12', 'Comentário do outro') RETURNING id", [club, game])).rows[0].id as string;
  });
  const goty = async () => committed(async (_c, client) => rowsOf(client, 'SELECT status, updated_at FROM goty_events WHERE edition_year = 2026'));
  const before = await goty();
  const failures = await withClients(2, async ([deleter, writer]) => {
    const d = session(deleter, keys);
    const w = session(writer, keys);
    await d.begin();
    await d.asService();
    assert.equal((await d.call<{ outcome: string }>('delete_user_account_data($1)', [P.V.id])).outcome, 'deleted');
    await w.begin();
    await w.asUser(P.V);
    await writer.query("SET LOCAL statement_timeout = '5s'");
    const out = [
      (await w.attempt('UPDATE club_settings SET vote_limit = 2, vote_limit_custom = true WHERE club_id = $1', [club])).error,
      (await w.attempt('DELETE FROM club_comments WHERE id = $1', [comment])).error,
      (await w.attempt("SELECT set_goty_event_settings(2026, 'locked')")).error,
    ].map((error) => [error?.code, error?.message]);
    await writer.query('ROLLBACK');
    await deleter.query('COMMIT');
    return out;
  });
  assert.deepEqual(failures, Array(3).fill(['42501', 'Account deletion in progress']));
  await committed(async (_c, client) => {
    assert.deepEqual(await rowsOf(client, 'SELECT vote_limit_custom FROM club_settings WHERE club_id = $1', [club]), [{ vote_limit_custom: false }]);
    assert.equal((await rowsOf(client, 'SELECT 1 FROM club_comments WHERE id = $1', [comment])).length, 1);
  });
  assert.deepEqual(await goty(), before);
});

test('unassured and deleted sessions are still rejected by assure_reader, profile_stats, profile_follows and api_gate', async () => {
  const live = person(161, 'vivo-stats@gmail.com');
  const gone = person(162, 'excluido-stats@gmail.com');
  const game = id(1601);
  await committed(async (c, client) => {
    await c.asService();
    await c.call('ensure_profile($1, $2)', [live.id, 'Pessoa Viva']);
    await c.call('ensure_profile($1, $2)', [gone.id, 'Pessoa Excluida']);
    await c.asOwner();
    await client.query('INSERT INTO games(id, title) VALUES ($1, $2)', [game, 'Jogo Publico']);
    await c.asUser(live);
    await c.call('save_registro($1, $2, $3)', [
      game,
      JSON.stringify({ id: randomUUID(), status_after: 'finished', finished_on: '2026-12-03', finished_precision: 'day', review: 'Excelente campanha principal do começo ao fim.', visibility: 'public' }),
      null,
    ]);
    await c.asService();
    assert.equal((await c.call<{ outcome: string }>('delete_user_account_data($1)', [gone.id])).outcome, 'deleted');
  });

  await committed(async (c) => {
    await c.asAnon();
    const anonStats = await c.call<{ logs: number; visible: boolean }>('profile_stats($1)', [live.id]);
    assert.equal(anonStats.visible, true);
    assert.equal(anonStats.logs, 1);
  });

  await committed(async (c) => {
    await c.asUser(live);
    assert.equal(await c.call<string>('api_gate($1)', ['catalog']), 'ok');
  });

  await committed(async (c) => {
    await c.asUser(gone);
    assert.equal((await c.attempt('SELECT private.assure_reader()')).error?.code, '42501');
    assert.equal((await c.attempt('SELECT explore_home()')).error?.code, '42501');
    assert.equal((await c.attempt('SELECT search_people()')).error?.code, '42501');
    assert.equal((await c.attempt('SELECT profile_stats($1)', [live.id])).error?.code, '42501');
    assert.equal((await c.attempt('SELECT profile_follows($1)', [live.id])).error?.code, '42501');
    assert.equal(await c.call<string>('api_gate($1)', ['catalog']), 'unassured');
  });
});

async function outboxOf(n: number, slug: string) {
  const owner = person(n, `${slug}-a@gmail.com`);
  const guest = person(n + 1, `${slug}-b@gmail.com`);
  await committed(async (c) => {
    await c.asService();
    for (const who of [owner, guest]) await c.call('ensure_profile($1)', [who.id]);
  });
  const club = await committed(async (c) => {
    await c.asUser(owner);
    return c.call<string>('(create_club($1, $1)).id', [slug]);
  });
  const invite = await committed(async (c) => {
    await c.asUser(owner);
    return c.call<{ token: string }>('create_club_invite($1)', [club]);
  });
  await committed(async (c) => {
    await c.asUser(guest);
    await c.call('redeem_club_invite($1)', [invite.token]);
  });

  const { d1, sqlite } = createD1();
  await upsertSubscription(d1, { userId: owner.id, endpoint: `https://fcm.googleapis.com/fcm/send/${slug}`, p256dh: 'k', auth: 'a', userAgent: null }, Date.now());
  const answer = (body: unknown) => ({ ok: true, status: 200, body });
  const asWorker = <T extends pg.QueryResultRow>(sql: string, params: unknown[]) =>
    committed(async (c, client) => {
      await c.asService();
      return (await client.query<T>(sql, params)).rows;
    });
  const neon = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      assert.equal(name, 'claim_user_push_jobs');
      return answer(await asWorker('SELECT * FROM claim_user_push_jobs($1)', [args.target_limit]));
    },
    call: async (method: string, path: string, { query, body }: { query: URLSearchParams; body?: Record<string, unknown> }) => {
      assert.equal(path, 'notification_outbox');
      if (method === 'GET') {
        assert.equal(query.get('recipient_user_id'), 'not.is.null');
        const states = query.get('state')!.slice('in.('.length, -1).split(',');
        return answer(await asWorker('SELECT id FROM notification_outbox WHERE recipient_user_id IS NOT NULL AND state = ANY ($1) LIMIT $2', [states, query.get('limit')]));
      }
      assert.deepEqual([method, query.get('state')], ['PATCH', 'eq.user_sending']);
      const ids = query.get('id')!.slice('in.('.length, -1).split(',');
      return answer(
        await asWorker("UPDATE notification_outbox SET state = $2, lease_until = $3, last_error = $4 WHERE id = ANY ($1) AND state = 'user_sending' RETURNING id", [ids, body!.state, body!.lease_until, body!.last_error]),
      );
    },
  } as unknown as Postgrest;
  return {
    d1,
    neon,
    owner,
    asWorker,
    drain: () => queueMemberPushes(d1, neon, Date.now()),
    queued: () => sqlite.prepare('SELECT user_id, channel, payload_json FROM push_outbox').all(),
    state: async () => (await asWorker('SELECT DISTINCT state FROM notification_outbox WHERE recipient_user_id = $1', [owner.id])).map((row) => row.state),
  };
}

test('the Worker claims, queues and closes each member push once on the real schema', async () => {
  const { owner, drain, queued, state } = await outboxOf(171, 'avisos');
  assert.equal((await drain()).waiting, false);
  assert.deepEqual(queued().map((row) => [row.user_id, row.channel]), [[owner.id, 'web']]);
  assert.ok(JSON.parse(String(queued()[0].payload_json)).title);
  assert.deepEqual(await state(), ['sent']);
  assert.deepEqual(await drain(), { queued: 0, waiting: false });
  assert.equal(queued().length, 1);
});

test('a push claimed by an isolate that died is still waiting until the lease of the real schema ends', async () => {
  const { d1, neon, owner, asWorker, drain, queued, state } = await outboxOf(173, 'lease');
  const broken = { ...d1, batch: () => Promise.reject(new Error('D1 is down')) } as unknown as D1Database;
  await assert.rejects(queueMemberPushes(broken, neon, Date.now()), /D1 is down/);
  assert.deepEqual(await state(), ['user_sending']);

  assert.deepEqual(await drain(), { queued: 0, waiting: true }, 'nothing to claim, but the notice was not delivered');
  await asWorker("UPDATE notification_outbox SET lease_until = now() - interval '1 second' WHERE recipient_user_id = $1", [owner.id]);
  assert.deepEqual(await drain(), { queued: 1, waiting: false });
  assert.deepEqual([queued().length, await state()], [1, ['sent']]);

  await asWorker("UPDATE notification_outbox SET state = 'user_sending', lease_until = now() - interval '1 second', attempts = 5 WHERE recipient_user_id = $1", [owner.id]);
  assert.deepEqual(await drain(), { queued: 0, waiting: false }, 'a notice out of attempts is closed, so it cannot keep Neon awake');
  assert.deepEqual(await state(), ['failed']);
});
