import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9611);
const db = connect();
const { as, asRoot, asService, call, failure, rows, resetLimits, step } = helpers(db, w);
const [GAME, OTHER_GAME] = w.GAMES;
const CUSTOM = w.id(250);
const REVIEW = 'Uma resenha com texto suficiente para aparecer na página do jogo.';
const NOTE = 'Nota que só o clube pode ler sobre este jogo.';
const READERS = [null, 'F', 'H', 'D', 'C'] as const;

interface Review { id: string; created_at: string; user: { id: string; name: string }; rating: number | null; review: string; spoiler: boolean }
interface ListCard { id: string; user: { id: string }; list: { title: string; item_count: number; covers: Array<{ game_id: string }> } }
interface Page<T> { items: T[]; has_more: boolean }

before(async () => {
  await setup(db, w);
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("INSERT INTO public.games(id, title, custom_club_id) VALUES ($1, 'Jogo secreto do clube', $2)", [CUSTOM, w.CLUB]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(() => teardown(db));

const signIn = async (key: UserKey) => {
  await as(key);
  await resetLimits();
};
const log = async (game: string, visibility: string, review: string | null, spoiler = false) =>
  (await rows<{ id: string }>(
    'INSERT INTO game_logs(game_id, visibility, rating, review, spoiler) VALUES ($1, $2, 8, $3, $4) RETURNING id',
    [game, visibility, review, spoiler]))[0].id;
async function list(title: string, visibility: string, games: string[]) {
  const [{ id }] = await rows<{ id: string }>('INSERT INTO game_lists(title, visibility) VALUES ($1, $2) RETURNING id', [title, visibility]);
  for (const [index, game] of games.entries()) await db.query('INSERT INTO game_list_items(list_id, game_id, position) VALUES ($1, $2, $3)', [id, game, index + 1]);
  return id;
}
const reviews = (game = GAME) => call<Page<Review>>('public_game_reviews($1)', [game]);
const lists = (game = GAME) => call<Page<ListCard>>('public_game_lists($1)', [game]);
const ids = (page: Page<{ id: string }>) => page.items.map((item) => item.id);
const everything = async () => JSON.stringify([await reviews(), await lists()]);

step('reviews: only the public ones with text, for everybody the same', async () => {
  await signIn('C');
  const open = await log(GAME, 'public', REVIEW, true);
  await log(GAME, 'followers', `${REVIEW} Seguidores.`);
  await log(GAME, 'private', `${REVIEW} Segredo.`);
  await log(GAME, 'public', null);
  await log(OTHER_GAME, 'public', `${REVIEW} De outro jogo.`);
  await signIn('H');
  await call('follow_user($1)', [w.U.C]);
  for (const reader of READERS) {
    await as(reader);
    const page = await reviews();
    assert.deepEqual(ids(page), [open], reader ?? 'signed out');
    assert.equal(page.has_more, false);
    const [review] = page.items;
    assert.deepEqual(Object.keys(review).sort(), ['created_at', 'id', 'rating', 'review', 'spoiler', 'user']);
    assert.deepEqual([review.user.id, review.rating, review.review, review.spoiler], [w.U.C, 8, REVIEW, true], 'the spoiler mark goes along');
  }
});

step('lists: only public lists that hold the game, without club games in them', async () => {
  await signIn('C');
  const open = await list('Aberta', 'public', [GAME, OTHER_GAME, CUSTOM]);
  await list('De seguidores', 'followers', [GAME]);
  await list('Privada', 'private', [GAME]);
  await list('Sem o jogo', 'public', [OTHER_GAME]);
  await signIn('H');
  await call('follow_user($1)', [w.U.C]);
  for (const reader of READERS) {
    await as(reader);
    const page = await lists();
    assert.deepEqual(ids(page), [open], reader ?? 'signed out');
    assert.deepEqual([page.items[0].user.id, page.items[0].list.item_count], [w.U.C, 2]);
    assert.deepEqual(page.items[0].list.covers.map((cover) => cover.game_id), [GAME, OTHER_GAME]);
  }
});

step('a closed profile appears to nobody, a follower and the owner included', async () => {
  await signIn('C');
  await log(GAME, 'public', REVIEW);
  await list('Aberta', 'public', [GAME]);
  await signIn('H');
  await call('follow_user($1)', [w.U.C]);
  assert.ok((await everything()).includes(w.U.C), 'an open profile is there');
  await asRoot();
  await db.query("UPDATE account_preferences SET library_visibility = 'private', profile_locked = true WHERE user_id = $1", [w.U.C]);
  for (const reader of READERS) {
    await as(reader);
    assert.ok(!(await everything()).includes(w.U.C), reader ?? 'signed out');
  }
});

step('a private note and a club comment about the game never appear beside a public review', async () => {
  await signIn('C');
  const open = await log(GAME, 'public', REVIEW);
  await db.query('INSERT INTO game_notes(user_id, game_id, body) VALUES ($1, $2, $3)', [w.U.C, GAME, NOTE]);
  await asRoot();
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("INSERT INTO club_comments(club_id, user_id, game_id, club_month, body) VALUES ($1, $2, $3, '2026-11', $4)", [w.CLUB, w.U.C, GAME, NOTE]);
  await db.query('SET LOCAL session_replication_role = origin');
  for (const reader of READERS) {
    await as(reader);
    assert.deepEqual(ids(await reviews()), [open], reader ?? 'signed out');
    assert.ok(!(await everything()).includes(NOTE), reader ?? 'signed out');
  }
});

step("a club's own game has no public reviews or lists, not even for its members", async () => {
  await signIn('C');
  await log(CUSTOM, 'public', REVIEW);
  await list('Do clube', 'public', [CUSTOM]);
  for (const reader of READERS) {
    await as(reader);
    assert.deepEqual([(await reviews(CUSTOM)).items, (await lists(CUSTOM)).items], [[], []], reader ?? 'signed out');
  }
});

step('a block hides each side from the other', async () => {
  for (const key of ['C', 'D'] as const) {
    await signIn(key);
    await log(GAME, 'public', REVIEW);
    await list(`Lista ${key}`, 'public', [GAME]);
  }
  await asRoot();
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U.C, w.U.D]);
  for (const [reader, hidden] of [['C', 'D'], ['D', 'C']] as const) {
    await as(reader);
    const seen = await everything();
    assert.ok(seen.includes(w.U[reader]) && !seen.includes(w.U[hidden]), reader);
  }
  await as('F');
  const seen = await everything();
  assert.ok(seen.includes(w.U.C) && seen.includes(w.U.D), 'a third person sees both');
});

step('pages are bounded and do not repeat', async () => {
  const known: string[] = [];
  for (const key of ['A', 'B', 'C', 'D', 'F'] as const) {
    await signIn(key);
    known.push(await log(GAME, 'public', REVIEW));
    await list(`Lista ${key}`, 'public', [GAME]);
  }
  await as(null);
  for (const name of ['public_game_reviews', 'public_game_lists']) {
    const seen: string[] = [];
    for (const offset of [0, 2, 4]) {
      const page = await call<Page<{ id: string }>>(`${name}($1, $2, 2)`, [GAME, offset]);
      assert.equal(page.has_more, offset < 4);
      seen.push(...ids(page));
    }
    assert.equal(new Set(seen).size, 5, name);
    assert.equal((await call<Page<unknown>>(`${name}($1, -5, 0)`, [GAME])).items.length, 1, 'odd bounds are clamped');
    assert.equal((await call<Page<unknown>>(`${name}($1, NULL, 9999)`, [GAME])).items.length, 5);
  }
  assert.equal(known.length, 5);
});

step('a revoked session reads nothing, and the service role may call', async () => {
  await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: w.U.C, role: 'authenticated', session_id: w.id(999), aal: 'aal1' })]);
  await db.query('SET LOCAL ROLE authenticated');
  assert.match((await failure('public_game_reviews($1)', [GAME])) || '', /Authentication required/);
  assert.match((await failure('public_game_lists($1)', [GAME])) || '', /Authentication required/);
  await asService();
  assert.deepEqual((await reviews()).items, []);
});
