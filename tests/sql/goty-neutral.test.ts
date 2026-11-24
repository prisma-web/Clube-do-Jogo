// GOTY 2026 and neutral votes with clubs (supabase/migrations/20261130080000_goty_neutral_multi_club.sql,
// docs/goty.md). One rolled-back transaction on the local stack:
//   npx tsx --test tests/sql/goty-neutral.test.ts
//
// The 2026 edition is moved to this file's club inside each step, so the people of the shared
// fixture play the GOTY roles: A owner, B admin, C and D members, E banned, F stranger, G former
// member, H member of another club only.
import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9701);
const db = connect();
const { as, asRoot, attempt, call, failure, rows, step } = helpers(db, w);

before(async () => {
  await setup(db, w);
  if (!(await rows("SELECT 1 FROM goty_events WHERE edition_year = 2026")).length) throw new Error('GOTY 2026 migration missing');
});
after(() => teardown(db));

async function gotyInThisClub() {
  await asRoot();
  await db.query('UPDATE goty_events SET club_id = $1 WHERE edition_year = 2026', [w.CLUB]);
}

async function visible() {
  const [row] = await rows<{ events: number; categories: number; nominees: number; votes: number; picks: number }>(
    `SELECT (SELECT count(*) FROM goty_events)::int AS events, (SELECT count(*) FROM goty_categories)::int AS categories,
            (SELECT count(*) FROM goty_nominees)::int AS nominees, (SELECT count(*) FROM goty_bolao_votes)::int AS votes,
            (SELECT count(*) FROM goty_personal_picks)::int AS picks`,
  );
  return row;
}

const vote = (user: string, nominee = 'tga2026:game-of-the-year:control-resonant') =>
  attempt(
    "INSERT INTO goty_bolao_votes(edition_year, user_id, category_id, nominee_id) VALUES (2026, $1, 'tga2026:game-of-the-year', $2)",
    [user, nominee],
  );

step('the 2026 edition belongs to the legacy club and its policies no longer open it to every account', async () => {
  await asRoot();
  const [event] = await rows<{ club_id: string }>('SELECT club_id FROM goty_events WHERE edition_year = 2026');
  assert.equal(event.club_id, '00000000-0000-4000-8000-000000000001');
  const policies = await rows<{ qual: string | null; with_check: string | null }>(
    "SELECT qual, with_check FROM pg_policies WHERE tablename LIKE 'goty_%' AND permissive = 'PERMISSIVE' AND policyname NOT LIKE 'Admins%'",
  );
  assert.ok(policies.length >= 13);
  for (const policy of policies) assert.doesNotMatch(`${policy.qual} ${policy.with_check}`, /auth\.role\(\)/);
});

step('only active members of the edition club read GOTY; strangers, banned and former members read nothing', async () => {
  await gotyInThisClub();
  await db.query(
    "INSERT INTO goty_bolao_votes(edition_year, user_id, category_id, nominee_id) VALUES (2026, $1, 'tga2026:game-of-the-year', 'tga2026:game-of-the-year:control-resonant')",
    [w.U.D],
  );
  const all = await visible();
  await as('C');
  assert.deepEqual(await visible(), all, 'a member sees the whole edition');
  assert.ok(all.categories === 30 && all.nominees > 100 && all.votes >= 1);
  for (const key of ['E', 'F', 'G', 'H'] as const) {
    await as(key);
    assert.deepEqual(await visible(), { events: 0, categories: 0, nominees: 0, votes: 0, picks: 0 }, key);
  }
  await as(null);
  assert.ok((await failure('(SELECT count(*) FROM goty_bolao_votes)')) !== null, 'anon has no table privilege');
});

step('members guess and pick for themselves; nobody outside the club writes', async () => {
  await gotyInThisClub();
  await as('C');
  assert.equal((await vote(w.U.C)).error, null);
  assert.ok((await vote(w.U.D)).error, 'not for someone else');
  assert.equal(
    (await attempt("INSERT INTO goty_personal_picks(edition_year, user_id, category_id, game_title) VALUES (2026, $1, 'personal2026:meu-goty', 'Jogo')", [w.U.C])).error,
    null,
  );
  for (const key of ['F', 'H', 'E'] as const) {
    await as(key);
    assert.ok((await vote(w.U[key])).error, key);
  }
});

step('a closed Bolão refuses new guesses; Seu GOTY follows its own switch', async () => {
  await gotyInThisClub();
  await db.query("UPDATE goty_events SET status = 'locked' WHERE edition_year = 2026");
  await as('C');
  assert.ok((await vote(w.U.C)).error);
  assert.equal(
    (await attempt("INSERT INTO goty_personal_picks(edition_year, user_id, category_id, game_title) VALUES (2026, $1, 'personal2026:meu-goty', 'Jogo')", [w.U.C])).error,
    null,
  );
});

step('winners and settings: club owner and admins (or platform admins), never members or strangers', async () => {
  await gotyInThisClub();
  for (const key of ['C', 'F'] as const) {
    await as(key);
    assert.match((await failure("set_goty_category_winner('tga2026:game-of-the-year', 'tga2026:game-of-the-year:control-resonant')")) || '', /administradores/, key);
    assert.match((await failure("set_goty_event_settings(2026, 'locked')")) || '', /administradores/, key);
  }
  for (const key of ['A', 'B'] as const) {
    await as(key);
    assert.equal(await failure("set_goty_category_winner('tga2026:game-of-the-year', 'tga2026:game-of-the-year:control-resonant')"), null, key);
    assert.equal(await call<string>("(set_goty_event_settings(2026, 'locked')).status"), 'locked', key);
  }
});

step('nominee covers: members fill empty ones; outsiders cannot', async () => {
  await gotyInThisClub();
  await db.query("UPDATE goty_nominees SET image_url = NULL WHERE id = 'tga2026:best-narrative:mixtape' OR id = 'tga2026:best-score-and-music:mixtape'");
  await as('F');
  assert.ok(await failure("update_goty_nominee_cover('tga2026:best-score-and-music:mixtape', 'https://x.test/a.jpg')"));
  await as('C');
  assert.equal(await failure("update_goty_nominee_cover('tga2026:best-score-and-music:mixtape', 'https://x.test/a.jpg')"), null);
  await asRoot();
  assert.deepEqual(await rows("SELECT image_url FROM goty_nominees WHERE id = 'tga2026:best-score-and-music:mixtape'"), [{ image_url: 'https://x.test/a.jpg' }]);
});

step("a club's custom game never enters GOTY", async () => {
  await gotyInThisClub();
  await db.query("SELECT set_config('clube.custom_game_write', 'on', true)");
  const [custom] = await rows<{ id: string }>(
    "INSERT INTO games(title, duration_hours, custom_club_id, created_by) VALUES ('Jogo da casa GOTY', 10, $1, $2) RETURNING id",
    [w.CLUB, w.U.C],
  );
  await db.query("SELECT set_config('clube.custom_game_write', '', true)");
  await as('C');
  const pick = await attempt(
    "INSERT INTO goty_personal_picks(edition_year, user_id, category_id, game_id, game_title) VALUES (2026, $1, 'personal2026:meu-goty', $2, 'Jogo da casa GOTY')",
    [w.U.C, custom.id],
  );
  assert.equal(pick.error?.message, 'custom_game_scope');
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
