import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9612);
const db = connect();
const { as, asRoot, call, failure, rows, resetLimits, step } = helpers(db, w);
const CUSTOM = w.id(250);
const MORE = [w.id(251), w.id(252), w.id(253)];

interface Cover { id: string; title: string; image_url: string | null }
interface Summary { id: string; title: string; visibility: string; item_count: number; covers: Cover[] }

before(async () => {
  await setup(db, w);
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("INSERT INTO public.games(id, title, custom_club_id) VALUES ($1, 'Jogo do clube', $2)", [CUSTOM, w.CLUB]);
  for (const id of MORE) await db.query("INSERT INTO public.games(id, title) VALUES ($1, 'Mais um jogo')", [id]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(() => teardown(db));

async function list(title: string, visibility: string, games: string[]) {
  const [{ id }] = await rows<{ id: string }>('INSERT INTO game_lists(title, visibility) VALUES ($1, $2) RETURNING id', [title, visibility]);
  for (const [index, game] of games.entries()) await db.query('INSERT INTO game_list_items(list_id, game_id, position) VALUES ($1, $2, $3)', [id, game, index + 1]);
  return id;
}

async function owner() {
  await as('C');
  await resetLimits();
  await list('Vazia', 'public', []);
  await list('Pública', 'public', [CUSTOM, ...w.GAMES, ...MORE]);
  await list('De seguidores', 'followers', [w.GAMES[1], CUSTOM]);
  await list('Privada', 'private', [w.GAMES[2]]);
  await as('H');
  await resetLimits();
  await call('follow_user($1)', [w.U.C]);
}

const summaries = (person: UserKey) => call<Summary[]>('list_summaries($1)', [w.U[person]]);
const byTitle = (found: Summary[]) => found.map(({ title, item_count, covers }) => ({ title, item_count, covers })).sort((a, b) => a.title.localeCompare(b.title));

const readableRows = async (source: string, params: unknown[]) =>
  byTitle((await rows<{ value: Summary }>(
    `SELECT jsonb_build_object('title', l.title, 'item_count', count(g.id),
       'covers', coalesce((jsonb_path_query_array(jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'image_url', g.image_url) ORDER BY i.position)
         FILTER (WHERE g.id IS NOT NULL), '$[0 to 4]')), '[]'::jsonb)) AS value
     FROM ${source} l LEFT JOIN game_list_items i ON i.list_id = l.id LEFT JOIN games g ON g.id = i.game_id
     GROUP BY l.id, l.title`, params)).map((row) => row.value));

step('every reader gets the count and covers of exactly the rows the policies let them read', async () => {
  await owner();
  const seen: Record<string, string[]> = {};
  for (const reader of ['C', 'A', 'E', 'H', 'F'] as const) {
    await as(reader);
    const found = byTitle(await summaries('C'));
    assert.deepEqual(found, await readableRows('(SELECT * FROM game_lists WHERE owner_id = $1)', [w.U.C]), reader);
    seen[reader] = found.map(({ title, item_count }) => `${title} ${item_count}`);
  }
  assert.deepEqual(seen.C, ['De seguidores 2', 'Privada 1', 'Pública 8', 'Vazia 0']);
  assert.deepEqual(seen.A, ['Pública 8', 'Vazia 0'], 'a member of the club counts the club game');
  assert.deepEqual(seen.H, ['De seguidores 1', 'Pública 7', 'Vazia 0'], 'a follower outside the club does not');
});

step('covers are the first five readable games in order', async () => {
  await owner();
  await as('F');
  const open = (await summaries('C')).find(({ title }) => title === 'Pública');
  assert.deepEqual(open?.covers.map(({ id }) => id), [...w.GAMES, MORE[0]]);
});

step('a blocked reader sees no lists, and a signed-out visitor cannot call it', async () => {
  await owner();
  await as('C');
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U.C, w.U.F]);
  await as('F');
  assert.deepEqual(await summaries('C'), []);
  await as(null);
  assert.match((await failure('list_summaries($1)', [w.U.C])) ?? '', /permission denied/);
});

step('the preview matches what the audience sees, and only for your own profile', async () => {
  await owner();
  await as('C');
  for (const follower of [true, false])
    assert.deepEqual(byTitle(await call<Summary[]>('list_summaries($1, $2)', [w.U.C, follower])), await readableRows('profile_preview_lists($1)', [follower]));
  await as('H');
  assert.deepEqual(await call('list_summaries($1, true)', [w.U.C]), []);
  await asRoot();
});

step('every reader of a dense crowd gets what the policies let them read, list by list', async () => {
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("CREATE TEMP TABLE crowd ON COMMIT DROP AS SELECT n, md5('crowd' || n)::uuid AS id FROM generate_series(1, 40) n");
  await db.query('GRANT SELECT ON crowd TO authenticated');
  const chance = (salt: string, percent: number) => `abs(hashtext(a.n || '${salt}' || b.n)) % 100 < ${percent}`;
  const pairs = (salt: string, percent: number) => `FROM crowd a, crowd b WHERE a.n <> b.n AND ${chance(salt, percent)}`;
  await db.query("INSERT INTO auth.users(id, email, aud, role) SELECT id, n || '@crowd.test', 'authenticated', 'authenticated' FROM crowd");
  await db.query('INSERT INTO auth.sessions(id, user_id) SELECT id, id FROM crowd');
  await db.query("INSERT INTO profiles(id, name) SELECT id, 'Pessoa ' || n FROM crowd");
  await db.query(`INSERT INTO user_follows(follower_id, followee_id) SELECT a.id, b.id ${pairs('follow', 25)}`);
  await db.query(`INSERT INTO user_blocks(user_id, blocked_user_id) SELECT a.id, b.id ${pairs('block', 6)}`);
  await db.query(`INSERT INTO club_memberships(club_id, user_id, status) SELECT c.id, a.id, (ARRAY['active', 'banned', 'left'])[1 + a.n % 3]
    FROM crowd a, (VALUES (1, $1::uuid), (2, $2::uuid)) c(n, id) WHERE (a.n + c.n) % 4 < 2`, [w.CLUB, w.OTHER_CLUB]);
  await db.query(`INSERT INTO games(id, title, custom_club_id) SELECT md5('crowd game' || n)::uuid, 'Jogo ' || n, CASE n % 3 WHEN 0 THEN $1::uuid WHEN 1 THEN $2::uuid END FROM generate_series(1, 30) n`, [w.CLUB, w.OTHER_CLUB]);
  await db.query("INSERT INTO game_statuses(user_id, game_id, status) SELECT a.id, md5('crowd game' || b.n)::uuid, 'want' FROM crowd a, generate_series(1, 30) b(n) WHERE " + chance('status', 8));
  await db.query("INSERT INTO game_lists(id, owner_id, title, visibility) SELECT md5(n || v)::uuid, id, n || ' ' || v, v FROM crowd, unnest(ARRAY['public', 'followers', 'private']) v");
  await db.query("INSERT INTO game_list_items(list_id, game_id, position) SELECT md5(a.n || v)::uuid, md5('crowd game' || b.n)::uuid, b.n FROM crowd a, unnest(ARRAY['public', 'followers', 'private']) v, generate_series(1, 30) b(n) WHERE " + chance("' || v || '", 30));
  await db.query('SET LOCAL session_replication_role = origin');
  let lists = 0;
  let hidden = 0;
  for (const { id } of await rows<{ id: string }>('SELECT id FROM crowd')) {
    await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id, role: 'authenticated', session_id: id, aal: 'aal1' })]);
    await db.query('RESET ROLE');
    const total = await rows<{ title: string; items: number }>('SELECT l.title, count(*)::int AS items FROM game_lists l JOIN game_list_items i ON i.list_id = l.id JOIN crowd c ON c.id = l.owner_id GROUP BY l.id');
    const items = new Map(total.map((row) => [row.title, row.items]));
    await db.query('SET LOCAL ROLE authenticated');
    const found = byTitle(await call<Summary[]>("(SELECT coalesce(jsonb_agg(s), '[]') FROM crowd c, jsonb_array_elements(list_summaries(c.id)) s)"));
    assert.deepEqual(found, await readableRows('(SELECT * FROM game_lists WHERE owner_id IN (SELECT id FROM crowd))', []), id);
    lists += found.length;
    hidden += found.filter((entry) => entry.item_count < (items.get(entry.title) ?? 0)).length;
  }
  assert.ok(lists > 1500 && hidden > 500, `${lists} lists compared, ${hidden} with a game hidden from the reader`);
});
