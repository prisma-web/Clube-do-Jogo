import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9611);
const db = connect();
const { as, asRoot, asService, call, failure, resetLimits, rows, step } = helpers(db, w);
const [G0] = w.GAMES;
const PRIVATE_REGISTROS = w.id(261);
const SHELVES = w.id(262);
const FRESH = w.id(263);
const Y = w.id(264);
const Z = w.id(265);
const LOCKED = w.id(266);
const PAIR = w.id(267);
const LISTED = w.id(268);
const CUSTOM = w.id(250);
const NAMES = new Map([[G0, 'G0'], [PRIVATE_REGISTROS, 'private registros'], [SHELVES, 'shelves'], [FRESH, 'fresh accounts'], [Y, 'Y'], [Z, 'Z'],
  [LOCKED, 'locked'], [PAIR, 'pair'], [LISTED, 'listed'], [CUSTOM, 'club game']]);
const OURS = [...NAMES.keys()];
const OLD: UserKey[] = ['A', 'B', 'C', 'D', 'H'];

interface Signal { game_id: string; score: number; people: number }
interface Trend { people: number | null; game: { id: string; title: string } }

before(async () => {
  await setup(db, w);
  for (const [n, game] of [PRIVATE_REGISTROS, SHELVES, FRESH, Y, Z, LOCKED, PAIR, LISTED].entries())
    await db.query('INSERT INTO public.games(id, title) VALUES ($1, $2)', [game, `Jogo em alta ${n}`]);
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("INSERT INTO public.games(id, title, custom_club_id) VALUES ($1, 'Jogo secreto do clube', $2)", [CUSTOM, w.CLUB]);
  await db.query('SET LOCAL session_replication_role = origin');
  await db.query("UPDATE auth.users SET created_at = now() - interval '30 days' WHERE id = ANY ($1)", [OLD.map((key) => w.U[key])]);
});
after(() => teardown(db));

const signIn = async (key: UserKey) => {
  await as(key);
  await resetLimits();
};
const registro = (game: string, visibility: string) =>
  call('save_registro($1, $2, $3)', [game, JSON.stringify({ id: randomUUID(), status_after: 'playing', started_on: '2026-12-01', started_precision: 'day', visibility }), null]);
const publicList = async (game: string) => {
  const [{ id }] = await rows<{ id: string }>("INSERT INTO game_lists(owner_id, title, visibility) VALUES (auth.uid(), 'Lista', 'public') RETURNING id");
  await db.query('INSERT INTO game_list_items(list_id, game_id, position) VALUES ($1, $2, 1)', [id, game]);
};
const shelf = (game: string) =>
  db.query("INSERT INTO game_statuses(user_id, game_id, status) VALUES (auth.uid(), $1, 'playing') ON CONFLICT (user_id, game_id) DO UPDATE SET status = 'playing'", [game]);

async function activity() {
  for (const [key, visibility] of [['C', 'public'], ['D', 'followers']] as const) {
    await signIn(key);
    await registro(G0, visibility);
  }
  await signIn('H');
  await db.query('INSERT INTO favorite_games(user_id, game_id, hidden) VALUES (auth.uid(), $1, false)', [G0]);
  await signIn('A');
  await shelf(G0);
  for (const key of OLD) {
    await signIn(key);
    await registro(PRIVATE_REGISTROS, 'private');
  }
  for (const key of ['A', 'B', 'D'] as const) {
    await signIn(key);
    await shelf(SHELVES);
  }
  for (const key of ['E', 'F', 'G'] as const) {
    await signIn(key);
    await registro(FRESH, 'public');
  }
  await asRoot();
}

const signals = async (atMost = 200) => {
  await asService();
  const found = await call<Signal[]>('trending_signals(30, 7, 3, 7, $1)', [atMost]);
  await asRoot();
  return found.filter(({ game_id }) => OURS.includes(game_id)).map(({ game_id, score, people }) => [NAMES.get(game_id), Math.round(score * 100) / 100, people]);
};

step('three people who show it on their profile qualify a game; a private shelf and the clubs that picked it change nothing', async () => {
  await activity();
  assert.deepEqual(await signals(), [['G0', 3 + 3 + 1.5, 3]],
    'C public and D followers-only registros and H favourite; A private shelf and the two clubs whose cycle is G0 add nothing');
});

step('identical public signals stay tied in the same order when someone adds one of them to a private shelf or a club picks it', async () => {
  for (const key of ['A', 'B', 'C'] as const) {
    await signIn(key);
    await registro(Y, 'public');
    await registro(Z, 'public');
  }
  await asRoot();
  const before = await signals();
  assert.deepEqual(before, [['Y', 9, 3], ['Z', 9, 3]]);
  await signIn('D');
  await shelf(Z);
  await registro(Z, 'private');
  await asRoot();
  await db.query('UPDATE club_cycles SET game_id = $1 WHERE id = $2', [Z, w.CYCLE]);
  assert.deepEqual(await signals(), before);
});

step('a locked profile never counts, whatever the visibility of its registros', async () => {
  for (const key of ['A', 'B', 'C'] as const) {
    await signIn(key);
    await registro(LOCKED, 'public');
  }
  await asRoot();
  await db.query('UPDATE account_preferences SET profile_locked = true WHERE user_id = $1', [w.U.C]);
  assert.ok(!(await signals()).some(([name]) => name === 'locked'), 'two unlocked people are not enough');
  await db.query('UPDATE account_preferences SET profile_locked = false WHERE user_id = $1', [w.U.C]);
  assert.deepEqual(await signals(), [['locked', 9, 3]]);
});

step('a private registro with Jogando, which rewrites the shelf, never qualifies a game; nor do shelves of private libraries', async () => {
  await activity();
  const shelves = await rows<{ n: number }>("SELECT count(*)::int AS n FROM game_statuses WHERE game_id = $1 AND status = 'playing'", [PRIVATE_REGISTROS]);
  assert.deepEqual(shelves, [{ n: OLD.length }], 'the private registros did reach the shelves');
  const found = (await signals()).map(([name]) => name);
  assert.ok(!found.includes('private registros'));
  assert.ok(!found.includes('shelves'));
});

step('three brand-new accounts cannot push a game; a week later the same three can, and a suspended account does not count', async () => {
  await activity();
  assert.ok(!(await signals()).some(([name]) => name === 'fresh accounts'));
  await db.query("UPDATE auth.users SET created_at = now() - interval '8 days' WHERE id = ANY ($1)", [[w.U.E, w.U.F, w.U.G]]);
  assert.deepEqual((await signals()).find(([name]) => name === 'fresh accounts'), ['fresh accounts', 9, 3]);
  await db.query('ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS banned_until timestamptz');
  await db.query("UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = $1", [w.U.H]);
  assert.ok(!(await signals()).some(([name]) => name === 'G0'), 'without H, G0 has two qualifying people');
});

step('a club game never enters, whoever plays it', async () => {
  await activity();
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("INSERT INTO game_logs(user_id, game_id, status_after, visibility, played_on) SELECT id, $1, 'playing', 'public', current_date FROM unnest($2::uuid[]) id",
    [CUSTOM, OLD.map((key) => w.U[key])]);
  await db.query('SET LOCAL session_replication_role = origin');
  assert.ok(!(await signals()).some(([name]) => name === 'club game'));
});

step('the limit applies after the qualifying rule, so a heavier game with too few people cannot push a real one out', async () => {
  await activity();
  for (const key of ['A', 'B'] as const) {
    await signIn(key);
    await registro(PAIR, 'public');
  }
  for (const key of ['A', 'B', 'C'] as const) {
    await signIn(key);
    await publicList(LISTED);
  }
  await asService();
  const top = await call<Signal[]>('trending_signals(30, 7, 3, 7, 2)');
  assert.deepEqual(top.map(({ game_id, score }) => [NAMES.get(game_id), Number(score)]), [['G0', 7.5], ['listed', 3]], 'pair (6, two people) sits between them before the rule');
  const everything = await call<Signal[]>('trending_signals(30, 7, 3, 7)');
  assert.ok(everything.every(({ people }) => people >= 3), 'nothing below three people leaves the database');
});

step('only the service reads the signals and saves the list', async () => {
  for (const reader of [null, 'C'] as Array<UserKey | null>) {
    await as(reader);
    assert.match((await failure('trending_signals(30, 7, 3, 7)')) || '', /permission denied/);
    assert.match((await failure("save_trending_games('[]'::jsonb)")) || '', /permission denied/);
  }
  await asService();
  assert.match((await failure("save_trending_games('{}'::jsonb)")) || '', /Invalid entries/);
});

step('every reader gets the saved list with its number, without club games or repeats, and a stale list is hidden', async () => {
  await activity();
  await asService();
  const ranked = (await call<Signal[]>('trending_signals(30, 7, 3, 7)')).map(({ game_id, people }) => ({ game_id, people }));
  const saved = await call<number>('save_trending_games($1::jsonb)', [JSON.stringify([...ranked, { game_id: CUSTOM, people: 5 }, { game_id: G0, people: 9 }])]);
  assert.equal(saved, ranked.length);
  for (const reader of [null, 'F', 'D'] as Array<UserKey | null>) {
    await as(reader);
    const trending = await call<Trend[]>('trending_games()');
    const ours = trending.filter(({ game }) => OURS.includes(game.id));
    assert.deepEqual(ours.map(({ game, people }) => [game.title, people]), [['Jogo fase 2 0', 3]], `${reader ?? 'signed out'}`);
    assert.deepEqual((await call<{ trending: Trend[] }>('explore_home()')).trending, trending);
    assert.ok(!JSON.stringify(trending).includes(w.U.C), 'nobody is named');
  }
  await asRoot();
  assert.deepEqual(await rows('SELECT count(*)::int AS n FROM private.trending_snapshot'), [{ n: 1 }]);
  await db.query("UPDATE private.trending_snapshot SET computed_at = now() - interval '2 days'");
  await as(null);
  assert.ok((await call<Trend[]>('trending_games()')).length > 0, 'yesterday’s list still shows');
  await asRoot();
  await db.query("UPDATE private.trending_snapshot SET computed_at = now() - interval '3 days 1 minute'");
  await as(null);
  assert.deepEqual(await call<Trend[]>('trending_games()'), [], 'a list the job stopped refreshing is hidden');
});
