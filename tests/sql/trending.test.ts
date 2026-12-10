import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9611);
const db = connect();
const { as, asRoot, asService, call, failure, rows, step } = helpers(db, w);
const [G0, G1, G2, G3] = w.GAMES;
const CUSTOM = w.id(250);
const OURS = [...w.GAMES, CUSTOM];

interface Signal { game_id: string; score: number; people: number }
interface Trend { people: number | null; game: { id: string; title: string } }

before(async () => {
  await setup(db, w);
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("INSERT INTO public.games(id, title, custom_club_id) VALUES ($1, 'Jogo secreto do clube', $2)", [CUSTOM, w.CLUB]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(() => teardown(db));

const days = (n: number) => `now() - interval '${n} days'`;

async function activity() {
  await asRoot();
  await db.query('SET LOCAL session_replication_role = replica');
  const { U } = w;
  await db.query(`INSERT INTO game_statuses(user_id, game_id, status, updated_at) VALUES
    ($1, $5, 'playing', now()), ($2, $6, 'want', ${days(14)}), ($3, $7, 'abandoned', now()), ($4, $7, 'playing', ${days(40)}),
    ($1, $8, 'playing', now()), ($2, $8, 'playing', now()), ($3, $8, 'playing', now())`,
  [U.C, U.H, U.D, U.E, G1, G2, G3, CUSTOM]);
  await db.query(`INSERT INTO game_logs(user_id, game_id, status_after, rating, visibility, implied, played_on, created_at) VALUES
    ($1, $4, NULL, 8, 'public', false, current_date, now()),
    ($2, $4, 'playing', NULL, 'private', true, current_date, now()),
    ($3, $5, NULL, 9, 'private', false, current_date, now()),
    ($2, $5, 'finished', NULL, 'public', false, '2019-05-01', now())`,
  [U.C, U.D, U.A, G1, G3]);
  await db.query('INSERT INTO favorite_games(user_id, game_id, hidden) VALUES ($1, $3, false), ($2, $4, true)', [U.E, U.B, G1, G3]);
  const list = async (owner: string, visibility: string, game: string) => {
    const [{ id }] = await rows<{ id: string }>('INSERT INTO game_lists(owner_id, title, visibility) VALUES ($1, $2, $3) RETURNING id', [owner, `Lista ${visibility}`, visibility]);
    await db.query('INSERT INTO game_list_items(list_id, game_id, position) VALUES ($1, $2, 1)', [id, game]);
  };
  await list(U.F, 'public', G2);
  await list(U.C, 'private', G3);
  await db.query('SET LOCAL session_replication_role = origin');
}

const signals = async () => {
  await asService();
  const found = (await call<Signal[]>('trending_signals(30, 7)')).filter(({ game_id }) => OURS.includes(game_id));
  return found.map(({ game_id, score, people }) => [w.GAMES.indexOf(game_id), Math.round(score * 100) / 100, people]);
};

step('the daily aggregate counts each person once, weighs what they did and lets older activity fade', async () => {
  await activity();
  assert.deepEqual(await signals(), [
    [1, 7.5, 3],
    [0, 4, 0],
    [2, Math.round((1 + 0.5 ** 2) * 100) / 100, 2],
  ], 'G1: playing, an implied log and a favourite, one rating on top of a play counts once; G0: two clubs picked it; G2: a public list today and a wish two weeks ago');
});

step('what a member hid, gave up, logged from years ago or did long ago never counts, nor a club game', async () => {
  await activity();
  const found = (await signals()).map(([game]) => game);
  assert.ok(!found.includes(3), 'private registro, hidden favourite, private list, abandoned shelf, a 2019 playthrough and a 40-day-old shelf');
  assert.ok(!found.includes(-1), 'the club game');
});

step('only the service reads the signals and saves the list', async () => {
  for (const reader of [null, 'C'] as Array<UserKey | null>) {
    await as(reader);
    assert.match((await failure('trending_signals(30, 7)')) || '', /permission denied/);
    assert.match((await failure("save_trending_games('[]'::jsonb)")) || '', /permission denied/);
  }
  await asService();
  assert.match((await failure("save_trending_games('{}'::jsonb)")) || '', /Invalid entries/);
});

step('every reader gets the saved list in order, without club games or repeats, and a new save replaces it', async () => {
  await asService();
  const saved = await call<number>('save_trending_games($1::jsonb)', [JSON.stringify([
    { game_id: G1, people: 3 }, { game_id: CUSTOM, people: 5 }, { game_id: G2, people: null }, { game_id: G1, people: 9 },
  ])]);
  assert.equal(saved, 2);
  for (const reader of [null, 'F', 'D'] as Array<UserKey | null>) {
    await as(reader);
    const trending = await call<Trend[]>('trending_games()');
    assert.deepEqual(trending.map(({ game, people }) => [game.id, people]), [[G1, 3], [G2, null]], `${reader ?? 'signed out'}`);
    assert.equal(trending[0].game.title, 'Jogo fase 2 1');
    const home = await call<{ trending: Trend[] }>('explore_home()');
    assert.deepEqual(home.trending, trending);
    assert.equal((await call<Trend[]>('trending_games(1)')).length, 1);
    assert.ok(!JSON.stringify(trending).includes(w.U.C), 'nobody is named');
  }
  await asService();
  await call('save_trending_games($1::jsonb)', [JSON.stringify([{ game_id: G0, people: null }])]);
  await as(null);
  assert.deepEqual((await call<Trend[]>('trending_games()')).map(({ game }) => game.id), [G0]);
  await asRoot();
  assert.deepEqual(await rows('SELECT count(*)::int AS n FROM private.trending_snapshot'), [{ n: 1 }]);
});
