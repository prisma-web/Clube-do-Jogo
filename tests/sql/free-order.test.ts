import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9811);
const db = connect();
const { as, asRoot, attempt, call, failure, resetLimits, rows, step } = helpers(db, w);
const [G0, G1, G2, G3] = w.GAMES;

before(() => setup(db, w));
after(() => teardown(db));

type Place = { game_id: string; position: number; placed_at: string };
const order = (placed: Place[]) => placed.map((place) => w.GAMES.indexOf(place.game_id));

async function shelve(status: string, games: string[]) {
  for (const game of games) await db.query('INSERT INTO game_statuses(user_id, game_id, status) VALUES (auth.uid(), $1, $2)', [game, status]);
}

step('the owner keeps a sort per shelf and per own list; nobody else reads or writes them', async () => {
  await as('C');
  await resetLimits();
  await call("set_shelf_sort('want', 'free')");
  await call("set_shelf_sort('want', 'title')");
  await call("set_shelf_sort('favorites', 'recent')");
  assert.deepEqual(await rows('SELECT shelf, sort FROM shelf_sorts ORDER BY shelf'), [{ shelf: 'favorites', sort: 'recent' }, { shelf: 'want', sort: 'title' }]);
  assert.match((await failure("set_shelf_sort('wishlist', 'free')")) ?? '', /shelf_sorts_shelf_check/);
  assert.match((await failure("set_shelf_sort('want', 'DROP TABLE')")) ?? '', /shelf_sorts_sort_check/);
  const list = (await rows<{ id: string }>("INSERT INTO game_lists(title, visibility) VALUES ('Para jogar', 'public') RETURNING id"))[0].id;
  await call('set_list_sort($1, $2)', [list, 'year']);
  await call('set_list_sort($1, $2)', [list, 'title']);
  assert.deepEqual(await rows('SELECT list_id, sort FROM list_sorts'), [{ list_id: list, sort: 'title' }]);
  assert.match((await attempt("INSERT INTO shelf_sorts(user_id, shelf, sort) VALUES (auth.uid(), 'want', 'free')")).error?.message ?? '', /permission denied/);
  assert.match((await attempt('DELETE FROM list_sorts')).error?.message ?? '', /permission denied/);

  await as('D');
  assert.deepEqual(await rows('SELECT * FROM shelf_sorts'), []);
  assert.deepEqual(await rows('SELECT * FROM list_sorts'), []);
  assert.equal(await failure('set_list_sort($1, $2)', [list, 'year']), 'Action not permitted', 'a public list is readable but its sort is the owner choice only');
  await as(null);
  assert.match((await attempt('SELECT * FROM shelf_sorts')).error?.message ?? '', /permission denied/);
  assert.match((await failure("set_shelf_sort('want', 'free')")) ?? '', /permission denied/);

  await as('C');
  await db.query('DELETE FROM game_lists WHERE id = $1', [list]);
  await asRoot();
  assert.deepEqual(await rows('SELECT * FROM list_sorts WHERE list_id = $1', [list]), [], 'the sort goes away with its list');
});

step('places are written only for games on that shelf, returned in order and pruned when a game leaves', async () => {
  await as('C');
  await resetLimits();
  await shelve('want', [G0, G1, G2]);
  await shelve('playing', [G3]);
  const placed = await call<Place[]>('place_shelf_games($1, $2, $3)', ['want', [G2, G0, G1, G3], [1, 2, 3, 4]]);
  assert.deepEqual(order(placed), [2, 0, 1], 'the playing game is not placed on want');
  assert.deepEqual(order(await call<Place[]>('place_shelf_games($1, $2, $3)', ['want', [G1], [1.5]])), [2, 1, 0], 'one move writes one row');
  await db.query("UPDATE game_statuses SET status = 'playing' WHERE user_id = auth.uid() AND game_id = $1", [G1]);
  assert.deepEqual(order(await call<Place[]>('place_shelf_games($1, $2, $3)', ['want', [G0], [0]])), [0, 2], 'the game that left is pruned on the next write');
  assert.deepEqual((await rows<{ shelf: string }>('SELECT DISTINCT shelf FROM shelf_positions')).map((row) => row.shelf), ['want']);

  assert.equal(await failure('place_shelf_games($1, $2, $3)', ['favorites', [G0], [1]]), 'shelf_order_invalid');
  assert.equal(await failure('place_shelf_games($1, $2, $3)', ['want', [G0, G2], [1]]), 'shelf_order_invalid');
  assert.equal(await failure('place_shelf_games($1, $2, $3)', ['want', [G0, G0], [1, 2]]), 'shelf_order_invalid');
  assert.match((await failure('place_shelf_games($1, $2, $3)', ['want', [G0], ['NaN']])) ?? '', /shelf_positions_position_range/);
  assert.match((await attempt('UPDATE shelf_positions SET position = 9')).error?.message ?? '', /permission denied/);

  await as('D');
  assert.deepEqual(await rows('SELECT * FROM shelf_positions'), [], 'shelf places are private to their owner');
  assert.deepEqual(order(await call<Place[]>('place_shelf_games($1, $2, $3)', ['want', [G0, G2], [1, 2]])), [], 'another member cannot place games of a shelf they do not have');
});

step('a rewrite refreshes placed_at so a game that came back is new again until it is placed', async () => {
  await as('C');
  await resetLimits();
  await shelve('want', [G0, G1]);
  await call('place_shelf_games($1, $2, $3)', ['want', [G0, G1], [1, 2]]);
  await asRoot();
  await db.query("UPDATE shelf_positions SET placed_at = now() - interval '1 hour'");
  await as('C');
  await call('place_shelf_games($1, $2, $3)', ['want', [G0], [3]]);
  const stale = await rows<{ game_id: string; stale: boolean }>(
    'SELECT p.game_id, s.updated_at > p.placed_at AS stale FROM shelf_positions p JOIN game_statuses s ON s.user_id = p.user_id AND s.game_id = p.game_id ORDER BY p.position');
  assert.deepEqual(stale, [{ game_id: G1, stale: true }, { game_id: G0, stale: false }], 'the rewritten row is stamped now; the older one reads as a game that came back');
});

step('a new game goes to the top of an unranked list and to the end of a ranked one', async () => {
  await as('H');
  await resetLimits();
  const free = (await rows<{ id: string }>("INSERT INTO game_lists(title) VALUES ('Livre') RETURNING id"))[0].id;
  const ranked = (await rows<{ id: string }>("INSERT INTO game_lists(title, ranked) VALUES ('Top', true) RETURNING id"))[0].id;
  const items = async (list: string) => (await rows<{ game_id: string; position: number }>('SELECT game_id, position FROM game_list_items WHERE list_id = $1 ORDER BY position', [list]))
    .map((item) => [w.GAMES.indexOf(item.game_id), item.position]);
  for (const game of [G0, G1, G2]) {
    await db.query('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2)', [free, game]);
    await db.query('INSERT INTO game_list_items(list_id, game_id) VALUES ($1, $2)', [ranked, game]);
  }
  assert.deepEqual(await items(free), [[2, 1], [1, 2], [0, 3]]);
  assert.deepEqual(await items(ranked), [[0, 1], [1, 2], [2, 3]]);
  await db.query('INSERT INTO game_list_items(list_id, game_id, position) VALUES ($1, $2, 4)', [free, G3]);
  assert.deepEqual((await items(free)).at(-1), [3, 4], 'an explicit position (undo) is kept');
  await db.query('SELECT reorder_game_list($1, $2)', [free, [G0, G1, G2, G3]]);
  assert.deepEqual((await items(free)).map((item) => item[0]), [0, 1, 2, 3]);
  assert.equal(await call<string>("current_setting('clube.list_shift', true)"), '', 'the shift flag is cleared after the insert');
});
