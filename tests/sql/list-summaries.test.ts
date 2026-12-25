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
