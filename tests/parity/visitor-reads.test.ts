import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { publicProfileStats, type StatsLog } from '../../packages/data/src/visitor-profile';
import { issuer, session, URLS, type Person } from './neon-session';

const id = (n: number) => `00000000-0000-4000-d0d0-${String(n).padStart(12, '0')}`;
const person = (n: number): Person => ({ id: id(n), email: `leitura${n}@gmail.com`, sessionId: randomUUID() });
const [OPEN, LOCKED, GONE] = [person(1), person(2), person(3)];
const GAME = id(101);
const GAMES = [GAME, id(102), id(103)];
const CUSTOM = id(104);
const REVIEW = 'Uma resenha com texto suficiente para aparecer na página do jogo.';

const db = new pg.Client({ connectionString: URLS.app });
const s = session(db, await issuer());
type Page = { items: Array<{ user: { id: string } }> };
const people = async (name: string) => (await s.call<Page>(`${name}($1)`, [GAME])).items.map(({ user }) => user.id).sort();

before(async () => {
  await db.connect();
  await s.begin();
  await db.query('TRUNCATE profiles, staff_posts CASCADE');
  await s.asService();
  for (const who of [OPEN, LOCKED, GONE]) await s.call('ensure_profile($1, $2)', [who.id, 'Pessoa']);
  await s.asOwner();
  for (const game of GAMES) await db.query("INSERT INTO games(id, title) VALUES ($1, 'Jogo')", [game]);
  for (const who of [OPEN, LOCKED, GONE]) {
    await s.asUser(who);
    for (const visibility of ['public', 'followers', 'private']) {
      await db.query('INSERT INTO game_logs(game_id, visibility, rating, review) VALUES ($1, $2, 8, $3)', [GAME, visibility, REVIEW]);
      const { rows } = await db.query('INSERT INTO game_lists(title, visibility) VALUES ($1, $2) RETURNING id', [visibility, visibility]);
      for (const game of GAMES) await db.query('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2)', [rows[0].id, game]);
    }
    await db.query('INSERT INTO favorite_games(user_id, game_id, hidden) VALUES ($1, $2, false), ($1, $3, true)', [who.id, GAME, GAMES[1]]);
  }
  await s.asOwner();
  await db.query(
    "INSERT INTO account_preferences(user_id, library_visibility, profile_locked) VALUES ($1, 'private', true) ON CONFLICT (user_id) DO UPDATE SET library_visibility = 'private', profile_locked = true",
    [LOCKED.id],
  );
  await db.query('UPDATE profiles SET deleted_at = now() WHERE id = $1', [GONE.id]);
});

after(async () => {
  await db.query('ROLLBACK').catch(() => undefined);
  await db.end();
});

test('the service role gets from the public functions what anon gets, plus only the accounts marked as deleted', async () => {
  for (const name of ['public_game_reviews', 'public_game_lists']) {
    await s.asAnon();
    assert.deepEqual(await people(name), [OPEN.id], `${name} as anon`);
    await s.asService();
    const seen = await people(name);
    assert.deepEqual(seen, [OPEN.id, GONE.id], `${name} as service_role`);
    const live = (await db.query('SELECT id::text AS id FROM profiles WHERE id = ANY ($1) AND deleted_at IS NULL', [seen])).rows.map((row) => row.id);
    assert.deepEqual(live, [OPEN.id], 'the filter the site applies');
  }
});

type Card = { id: string; user: { id: string }; list?: { visibility: string }; log?: { visibility: string } };
type Home = { posts: Array<{ title: string }>; trending: Array<{ game: { id: string } }>; reviews: Card[]; lists: Card[]; people: Array<{ id: string }> };
type People = { items: Array<{ id: string; favorites: Array<{ game_id: string }> }> };

async function eachRole<T>(read: () => Promise<T>): Promise<{ anon: T; service: T }> {
  const answers: T[] = [];
  for (const role of [s.asAnon, s.asService]) {
    await s.asOwner();
    await db.query('DELETE FROM private.explore_cache');
    await role();
    answers.push(await read());
  }
  return { anon: answers[0], service: answers[1] };
}

test('the service role gets from explore_home and search_people exactly what anon gets', async () => {
  await s.asOwner();
  const club = (await db.query("INSERT INTO clubs(name, slug) VALUES ('Clube Fechado', 'clube-fechado') RETURNING id")).rows[0].id;
  await db.query("SELECT set_config('clube.custom_game_write', 'on', true)");
  await db.query("INSERT INTO games(id, title, custom_club_id) VALUES ($1, 'Jogo do clube', $2)", [CUSTOM, club]);
  await db.query("INSERT INTO club_memberships(club_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')", [club, OPEN.id]);
  await db.query('INSERT INTO favorite_games(user_id, game_id) VALUES ($1, $2)', [OPEN.id, CUSTOM]);
  await db.query("SELECT set_config('clube.custom_game_write', '', true)");
  await db.query("INSERT INTO staff_posts(title, published_at) VALUES ('Publicado', now() - interval '1 day'), ('Agendado', now() + interval '1 day'), ('Rascunho', NULL)");
  await db.query('INSERT INTO private.trending_snapshot(entries) VALUES ($1) ON CONFLICT (id) DO UPDATE SET entries = excluded.entries, computed_at = now()', [
    JSON.stringify([CUSTOM, GAME].map((game_id) => ({ game_id, people: 3 }))),
  ]);

  const home = await eachRole(() => s.call<Home>('explore_home()'));
  assert.deepEqual(home.service, home.anon);
  assert.deepEqual(home.service.posts.map(({ title }) => title), ['Publicado']);
  assert.deepEqual(home.service.trending.map(({ game }) => game.id), [GAME]);
  assert.deepEqual(home.service.reviews.map(({ user, log }) => [user.id, log?.visibility]), [[OPEN.id, 'public']]);
  assert.deepEqual(home.service.lists.map(({ user, list }) => [user.id, list?.visibility]), [[OPEN.id, 'public']]);
  assert.deepEqual(home.service.people.map((who) => who.id), [OPEN.id]);

  const found = await eachRole(() => s.call<People>('search_people()'));
  assert.deepEqual(found.service, found.anon);
  assert.deepEqual(found.service.items.map((who) => [who.id, who.favorites.map(({ game_id }) => game_id)]), [[OPEN.id, [GAME]]]);
});

test('public_game_lists without the deleted accounts gives the service role the lists search_lists gives anon', async () => {
  await s.asAnon();
  const visitor = (await s.call<{ items: Card[] }>('search_lists()')).items;
  assert.deepEqual(visitor.map(({ user, list }) => [user.id, list?.visibility]), [[OPEN.id, 'public']]);
  await s.asService();
  const cards = (await s.call<{ items: Card[] }>('public_game_lists($1)', [GAME])).items;
  const live = (await db.query('SELECT id::text AS id FROM profiles WHERE id = ANY ($1) AND deleted_at IS NULL', [cards.map(({ user }) => user.id)])).rows.map((row) => row.id);
  assert.deepEqual(cards.filter(({ user }) => live.includes(user.id)), visitor);
});

test('a public list never shows a visitor the game of a closed club, and one made only of them does not appear', async () => {
  await s.asOwner();
  const lists: string[] = [];
  for (const games of [[CUSTOM], [GAMES[2], CUSTOM]]) {
    const { rows } = await db.query("INSERT INTO game_lists(owner_id, title, visibility) VALUES ($1, 'Com jogo do clube', 'public') RETURNING id::text AS id", [OPEN.id]);
    lists.push(rows[0].id);
    for (const game of games) await db.query('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2)', [rows[0].id, game]);
  }
  const [onlyClub, mixed] = lists;
  type Counted = { items: Array<{ id: string; list: { item_count: number; covers: Array<{ game_id: string }> } }> };
  for (const role of [s.asAnon, s.asService]) {
    await role();
    assert.deepEqual((await s.call<Counted>('public_game_lists($1)', [CUSTOM])).items, []);
    const found = (await s.call<Counted>('public_game_lists($1)', [GAMES[2]])).items;
    assert.ok(!found.some((card) => card.id === onlyClub));
    const card = found.find(({ id: listId }) => listId === mixed);
    assert.deepEqual([card?.list.item_count, card?.list.covers.map(({ game_id }) => game_id)], [1, [GAMES[2]]]);
  }
});

test('the rule of the public list page opens to the service role exactly the lists anon reads', async () => {
  await s.asOwner();
  const erased = id(4);
  await db.query("INSERT INTO profiles(id, name) VALUES ($1, 'Pessoa')", [erased]);
  await db.query("INSERT INTO game_lists(owner_id, title, visibility) VALUES ($1, 'De conta em exclusão', 'public')", [erased]);
  await db.query('INSERT INTO private.deleted_accounts(user_id) VALUES ($1)', [erased]);
  const mine = [OPEN.id, LOCKED.id, GONE.id, erased];
  const lists = async (where: string) => (await db.query(`SELECT id::text AS id, owner_id::text AS owner, visibility FROM game_lists WHERE owner_id = ANY ($1) AND ${where} ORDER BY id`, [mine])).rows;
  const all = await lists('true');
  assert.deepEqual([...new Set(all.map(({ owner }) => owner))].sort(), [...mine].sort());
  await s.asAnon();
  const visitor = await lists('true');
  assert.ok(visitor.length);
  assert.deepEqual([...new Set(visitor.map(({ owner, visibility }) => `${owner} ${visibility}`))], [`${OPEN.id} public`]);
  await s.asService();
  const opened = [];
  for (const list of await lists("visibility = 'public'")) {
    const owner = await s.call<{ can_view: boolean; profile_locked: boolean } | null>('public_profile($1)', [list.owner]);
    if (owner?.can_view && !owner.profile_locked) opened.push(list);
  }
  assert.deepEqual(opened, visitor);
});

test('the rule of the public profile page opens to the service role exactly the profile anon reads', async () => {
  await s.asUser(OPEN);
  for (const [game, rating, status, liked, day] of [[GAMES[1], 5, 'completed', true, '2020-02-01'], [GAMES[2], null, 'abandoned', false, '2026-01-01']])
    await db.query("INSERT INTO game_logs(game_id, visibility, rating, status_after, liked, played_on) VALUES ($1, 'public', $2, $3, $4, $5)", [game, rating, status, liked, day]);
  await s.asOwner();
  const everyone = [OPEN.id, LOCKED.id, GONE.id, id(4), id(99)];
  const rows = (table: string, owner: string, who: string, where: string) =>
    db.query(`SELECT t.* FROM ${table} t WHERE t.${owner} = $1 AND ${where} ORDER BY t::text`, [who]).then((answer) => answer.rows);
  const catalog = 'EXISTS (SELECT 1 FROM games g WHERE g.id = t.game_id AND g.custom_club_id IS NULL)';
  const read = async (who: string, own: boolean) => ({
    logs: await rows('game_logs', 'user_id', who, own ? `visibility = 'public' AND ${catalog}` : 'true'),
    lists: await rows('game_lists', 'owner_id', who, own ? "visibility = 'public'" : 'true'),
    favorites: await rows('favorite_games', 'user_id', who, own ? `NOT hidden AND ${catalog}` : catalog),
  });
  for (const who of everyone) {
    await s.asAnon();
    const visitor = await read(who, false);
    const stats = await s.call<Record<string, unknown> | null>('profile_stats($1)', [who]);
    await s.asService();
    const card = await s.call<{ can_view: boolean; profile_locked: boolean } | null>('public_profile($1)', [who]);
    const open = Boolean(card?.can_view && !card.profile_locked);
    assert.equal(open, who === OPEN.id, who);
    if (!open) {
      assert.deepEqual(visitor, { logs: [], lists: [], favorites: [] }, who);
      continue;
    }
    const site = await read(who, true);
    assert.deepEqual(site, visitor);
    const follows = await s.call<{ followers: number; following: number }>('follow_counts($1)', [who]);
    const logs = site.logs.map((log) => ({ ...log, rating: log.rating === null ? null : Number(log.rating), played_on: log.played_on.toLocaleDateString('en-CA') })) as StatsLog[];
    const counts = { ...follows, reviews: site.logs.filter((log) => log.review !== null).length, lists: site.lists.length };
    assert.deepEqual(publicProfileStats(who, logs, counts), stats);
  }
});

test('the club card is the same for anon and the service role, and an archived club has none', async () => {
  await s.asUser(OPEN);
  const club = await s.call<string>('(create_club($1, $2)).id', ['Clube Leitura', 'clube-leitura']);
  const card = () => s.call('public_club_card($1, true)', ['clube-leitura']);
  await s.asAnon();
  const visitor = await card();
  assert.ok(visitor);
  await s.asService();
  assert.deepEqual(await card(), visitor);
  await s.asOwner();
  await db.query('UPDATE clubs SET archived_at = now() WHERE id = $1', [club]);
  await s.asService();
  assert.equal(await card(), null);
});
