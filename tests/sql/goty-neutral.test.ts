import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9701);
const db = connect();
const { as, asRoot, attempt, call, failure, resetLimits, rows, step } = helpers(db, w);

before(async () => {
  await setup(db, w);
  if (!(await rows("SELECT 1 FROM goty_events WHERE edition_year = 2026")).length) throw new Error('GOTY 2026 migration missing');
  await db.query("UPDATE goty_events SET voting_opens_at = now() - interval '1 day', voting_closes_at = now() + interval '1 day' WHERE edition_year = 2026");
});
after(() => teardown(db));

const GOTY = 'tga2026:game-of-the-year';
const NOMINEE = `${GOTY}:control-resonant`;

const vote = (user: string, nominee = NOMINEE) =>
  attempt('INSERT INTO goty_bolao_votes(edition_year, user_id, category_id, nominee_id) VALUES (2026, $1, $2, $3)', [user, GOTY, nominee]);
const pick = (user: string) =>
  attempt("INSERT INTO goty_personal_picks(edition_year, user_id, category_id, game_title) VALUES (2026, $1, 'personal2026:meu-goty', 'Jogo')", [user]);

async function answers(...keys: UserKey[]) {
  await asRoot();
  for (const key of keys) {
    assert.equal((await vote(w.U[key])).error, null);
    assert.equal((await pick(w.U[key])).error, null);
    await db.query('INSERT INTO goty_bolao_submissions(edition_year, user_id, confirmed_at) VALUES (2026, $1, now())', [w.U[key]]);
  }
}

async function listed() {
  const people = async (table: string) =>
    (await rows<{ user_id: string }>(`SELECT DISTINCT user_id FROM ${table} WHERE user_id = ANY ($1)`, [Object.values(w.U)]))
      .map((row) => (Object.keys(w.U) as UserKey[]).find((key) => w.U[key] === row.user_id)!)
      .sort();
  const votes = await people('goty_bolao_votes');
  assert.deepEqual(await people('goty_bolao_submissions'), votes);
  assert.deepEqual(await people('goty_personal_picks'), votes);
  return votes;
}

type PersonGoty = { profile: { id: string; name: string }; votes: Array<{ nominee_id: string }>; submission: { confirmed_at: string } | null; picks: Array<{ game_title: string }> };
const personGoty = (key: UserKey) => call<PersonGoty | null>('profile_goty($1, 2026)', [w.U[key]]);

async function admin(key: UserKey) {
  await asRoot();
  await db.query("INSERT INTO user_roles(user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'", [w.U[key]]);
}

step('the edition, its categories and nominees are open to every account, in a club or not', async () => {
  for (const key of ['C', 'E', 'F', 'G', 'H'] as const) {
    await as(key);
    const [row] = await rows<{ events: number; categories: number; nominees: number; personal: number }>(
      `SELECT (SELECT count(*) FROM goty_events)::int AS events, (SELECT count(*) FROM goty_categories)::int AS categories,
              (SELECT count(*) FROM goty_nominees)::int AS nominees, (SELECT count(*) FROM goty_personal_categories)::int AS personal`,
    );
    assert.equal(row.events, 1, key);
    assert.equal(row.categories, 30, key);
    assert.ok(row.nominees > 100, key);
    assert.equal(row.personal, 9, key);
  }
  await as(null);
  assert.ok((await attempt('SELECT count(*) FROM goty_bolao_votes')).error, 'signed out has no table privilege');
  assert.ok(await failure('profile_goty($1, 2026)', [w.U.C]), 'signed out has no function privilege');
});

step('lists show my clubs and the people I follow; a stranger, a banned and a former member see only themselves', async () => {
  await answers('A', 'C', 'D', 'F', 'G', 'H');
  await as('C');
  assert.deepEqual(await listed(), ['A', 'C', 'D'], 'a clubmate');
  await as('F');
  assert.deepEqual(await listed(), ['F'], 'a stranger');
  await as('G');
  assert.deepEqual(await listed(), ['G'], 'a former member');
  await as('E');
  assert.deepEqual(await listed(), [], 'a banned member');
  await as('F');
  await resetLimits();
  await call('follow_user($1)', [w.U.C]);
  assert.deepEqual(await listed(), ['C', 'F'], 'a follower');
  await as('C');
  assert.deepEqual(await listed(), ['A', 'C', 'D'], 'being followed does not list the follower');
});

step("one person's GOTY opens by id to any account, like the profile", async () => {
  await answers('C');
  for (const key of ['C', 'D', 'F', 'H'] as const) {
    await as(key);
    const goty = await personGoty('C');
    assert.equal(goty?.profile.name, 'Pessoa C', key);
    assert.deepEqual(goty?.votes.map((item) => item.nominee_id), [NOMINEE], key);
    assert.deepEqual(goty?.picks.map((item) => item.game_title), ['Jogo'], key);
    assert.ok(goty?.submission?.confirmed_at, key);
  }
  assert.deepEqual((await personGoty('F'))?.votes, [], 'nobody is left out for having no answers');
  assert.equal(await call('profile_goty($1, 2026)', [w.id(999)]), null);
});

step('a block hides both sides, in the lists and by id, clubmates and followers included', async () => {
  await answers('C', 'D', 'F');
  await as('F');
  await resetLimits();
  await call('follow_user($1)', [w.U.C]);
  await asRoot();
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2), ($1, $3)', [w.U.C, w.U.D, w.U.F]);
  await as('C');
  assert.deepEqual(await listed(), ['C']);
  assert.equal(await personGoty('D'), null);
  for (const key of ['D', 'F'] as const) {
    await as(key);
    assert.deepEqual(await listed(), [key]);
    assert.equal(await personGoty('C'), null, key);
  }
});

step('each person answers once, for themselves, with or without a club', async () => {
  for (const key of ['C', 'F', 'H'] as const) {
    await as(key);
    assert.equal((await vote(w.U[key])).error, null, key);
    assert.equal((await pick(w.U[key])).error, null, key);
    assert.ok((await vote(w.U.D)).error, 'not for someone else');
    assert.ok((await pick(w.U.D)).error, 'not for someone else');
    assert.equal((await vote(w.U[key])).error?.code, '23505', 'one guess per category, however many clubs');
  }
});

step('a closed Bolão refuses new guesses; Seu GOTY follows its own switch', async () => {
  await asRoot();
  await db.query("UPDATE goty_events SET status = 'locked' WHERE edition_year = 2026");
  await as('C');
  assert.ok((await vote(w.U.C)).error);
  assert.equal((await pick(w.U.C)).error, null);
  await asRoot();
  await db.query('UPDATE goty_events SET personal_voting_open = false WHERE edition_year = 2026');
  await as('D');
  assert.ok((await pick(w.U.D)).error);
});

step('the Bolão takes guesses only between its opening and closing times', async () => {
  for (const [opens, closes] of [['-2 days', '-1 day'], ['1 day', '2 days']]) {
    await asRoot();
    await db.query('UPDATE goty_events SET voting_opens_at = now() + $1::interval, voting_closes_at = now() + $2::interval WHERE edition_year = 2026', [opens, closes]);
    await as('C');
    assert.equal((await vote(w.U.C)).error?.code, '42501', `${opens} to ${closes}`);
  }
});

step('winners and settings: platform admins only, never the owner of a club', async () => {
  const winner = `set_goty_category_winner('${GOTY}', '${NOMINEE}')`;
  for (const key of ['A', 'C', 'F'] as const) {
    await as(key);
    assert.equal(await call('goty_can_manage(2026)'), false, key);
    assert.match((await failure(winner)) || '', /administradores/, key);
    assert.match((await failure("set_goty_event_settings(2026, 'locked')")) || '', /administradores/, key);
  }
  await admin('F');
  await as('F');
  assert.equal(await call('goty_can_manage(2026)'), true);
  assert.equal(await failure(winner), null);
  assert.equal(await call<string>("(set_goty_event_settings(2026, 'locked')).status"), 'locked');
});

step('the cover function of the older app still fills empty covers for members of the edition club only', async () => {
  await asRoot();
  await db.query('UPDATE goty_events SET club_id = $1 WHERE edition_year = 2026', [w.CLUB]);
  await db.query('UPDATE goty_nominees SET image_url = NULL WHERE id = $1', [NOMINEE]);
  await as('F');
  assert.ok(await failure("update_goty_nominee_cover($1, 'https://x.test/a.jpg')", [NOMINEE]));
  await as('C');
  assert.equal(await failure("update_goty_nominee_cover($1, 'https://x.test/a.jpg')", [NOMINEE]), null);
});

step('an open edition can exist without a club', async () => {
  await asRoot();
  await db.query('UPDATE goty_events SET club_id = NULL WHERE edition_year = 2026');
  await as('F');
  assert.equal((await vote(w.U.F)).error, null);
});

step("a club's custom game never enters GOTY", async () => {
  await asRoot();
  await db.query("SELECT set_config('clube.custom_game_write', 'on', true)");
  const [custom] = await rows<{ id: string }>(
    "INSERT INTO games(title, duration_hours, custom_club_id, created_by) VALUES ('Jogo da casa GOTY', 10, $1, $2) RETURNING id",
    [w.CLUB, w.U.C],
  );
  await db.query("SELECT set_config('clube.custom_game_write', '', true)");
  await as('C');
  const customPick = await attempt(
    "INSERT INTO goty_personal_picks(edition_year, user_id, category_id, game_id, game_title) VALUES (2026, $1, 'personal2026:meu-goty', $2, 'Jogo da casa GOTY')",
    [w.U.C, custom.id],
  );
  assert.equal(customPick.error?.message, 'custom_game_scope');
});

step('neutral: an answer in club_ranking (live), zero points, my_choice neutral', async () => {
  await as('C');
  await db.query("INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'neutral')", [w.CLUB, w.U.C, w.GAMES[2]]);
  assert.ok((await attempt("INSERT INTO votes(club_id, user_id, game_id, vote_month, choice, reason) VALUES ($1, $2, $3, '2026-12', 'neutral', 'other')", [w.CLUB, w.U.C, w.GAMES[3]])).error, 'no reason on neutral');
  await as('D');
  await db.query("INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')", [w.CLUB, w.U.D, w.GAMES[2]]);
  await as('C');
  const ranking = await call<{ mode: string; items: Array<Record<string, unknown>> }>('club_ranking($1, $2)', [w.CLUB, '2026-12']);
  assert.equal(ranking.mode, 'live');
  const [item] = ranking.items;
  assert.equal(item.neutral_count, 1);
  assert.equal(item.would_play_count, 1);
  assert.equal(item.points, 1);
  assert.equal(item.my_choice, 'neutral');
  assert.deepEqual((item.neutral as Array<{ id: string }>).map((p) => p.id), [w.U.C]);
});

step('neutral: frozen into the snapshot, out of the legacy score, readable afterwards', async () => {
  await as('C');
  await db.query("INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'neutral')", [w.CLUB, w.U.C, w.GAMES[2]]);
  await as('D');
  await db.query("INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')", [w.CLUB, w.U.D, w.GAMES[2]]);
  await asRoot();
  await db.query("SELECT freeze_scoped_cycle($1, '2026-11', '2026-12')", [w.CLUB]);
  const [snap] = await rows<{ vote_count: number; neutral_count: number; neutral_user_ids: string[]; legacy_total_points: string; playtime_points: string; rating_multiplier: string }>(
    "SELECT vote_count, neutral_count, neutral_user_ids, legacy_total_points, playtime_points, rating_multiplier FROM ranking_snapshots WHERE club_id = $1 AND voting_month = '2026-11' AND game_id = $2",
    [w.CLUB, w.GAMES[2]],
  );
  assert.equal(snap.vote_count, 2, 'neutral is participation');
  assert.equal(snap.neutral_count, 1);
  assert.deepEqual(snap.neutral_user_ids, [w.U.C]);
  const legacy = Math.round(1 * 2 * Number(snap.playtime_points) * Number(snap.rating_multiplier) * 10) / 10;
  assert.equal(Number(snap.legacy_total_points), legacy, 'one Jogaria vote, the neutral one left out');
  await db.query("UPDATE club_cycles SET status = 'closed', closed_at = now() WHERE id = $1", [w.CYCLE]);
  await as('C');
  const ranking = await call<{ mode: string; items: Array<Record<string, unknown>> }>('club_ranking($1, $2)', [w.CLUB, '2026-12']);
  assert.equal(ranking.mode, 'snapshot');
  assert.equal(ranking.items[0].neutral_count, 1);
  assert.equal(ranking.items[0].my_choice, 'neutral');
});
