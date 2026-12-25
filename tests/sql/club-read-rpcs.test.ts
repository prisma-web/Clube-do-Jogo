import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { computeClubBadges, type ClubBadgeInput, type ProgressStatus } from '@clube-do-jogo/domain';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9621);
const db = connect();
const { as, asService, asRoot, attempt, call, failure, rows, step } = helpers(db, w);
const [G0, G1, G2, G3] = w.GAMES;
const day = (date: string) => `${date}T12:00:00Z`;

type Row = Record<string, unknown>;
const iso = (row: Row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]));
const status = (value: unknown): ProgressStatus => (value === 'finished' || value === 'started' ? value : 'not_started');

async function badgeInputTheOldWay(clubId: string): Promise<ClubBadgeInput> {
  const cycles = (await rows('SELECT month, game_id, status, started_at, closed_at FROM club_cycles WHERE club_id = $1 AND game_id IS NOT NULL ORDER BY month', [clubId]))
    .map(iso).map(row => ({ ...row, status: row.status === 'active' ? 'active' : 'closed' })) as unknown as ClubBadgeInput['cycles'];
  const members = (await rows<{ user_id: string }>("SELECT user_id FROM club_memberships WHERE club_id = $1 AND status = 'active'", [clubId])).map(row => row.user_id);
  const closed = cycles.filter(cycle => cycle.status === 'closed').map(cycle => cycle.month);
  const games = await rows('SELECT id, title, image_url FROM games WHERE id = ANY($1::uuid[])', [cycles.map(cycle => cycle.game_id)]);
  const snapshots = (await rows('SELECT cycle_month, game_id, user_id, status, finished_at FROM cycle_progress_snapshots WHERE club_id = $1', [clubId])).map(iso);
  const comments = (await rows('SELECT id, user_id, game_id, club_month, created_at FROM club_comments WHERE club_id = $1 AND club_month = ANY($2::text[])', [clubId, closed])).map(iso);
  const reactions = await rows('SELECT comment_id, user_id, club_month FROM comment_reactions WHERE club_id = $1 AND club_month = ANY($2::text[])', [clubId, closed]);
  const snapshotted = new Set(snapshots.map(row => `${row.cycle_month}|${row.game_id}`));
  const liveGames = [...new Set(cycles.filter(cycle => cycle.status === 'active' || !snapshotted.has(`${cycle.month}|${cycle.game_id}`)).map(cycle => cycle.game_id))];
  const live = (await rows('SELECT game_id, user_id, status, finished_at FROM game_progress WHERE game_id = ANY($1::uuid[]) AND user_id = ANY($2::uuid[])', [liveGames, members])).map(iso);
  return {
    cycles,
    games: games as unknown as ClubBadgeInput['games'],
    progressSnapshots: snapshots.map(row => ({ ...row, status: status(row.status) })) as unknown as ClubBadgeInput['progressSnapshots'],
    liveProgress: live.map(row => ({ ...row, status: status(row.status) })) as unknown as ClubBadgeInput['liveProgress'],
    comments: comments as unknown as ClubBadgeInput['comments'],
    reactions: reactions as unknown as ClubBadgeInput['reactions'],
  };
}

async function badgeInputFromRpc(clubId: string): Promise<ClubBadgeInput> {
  const input = await call<ClubBadgeInput>('club_badge_input($1)', [clubId]);
  return {
    ...input,
    progressSnapshots: input.progressSnapshots.map(row => ({ ...row, status: status(row.status) })),
    liveProgress: input.liveProgress.map(row => ({ ...row, status: status(row.status) })),
  };
}

before(async () => {
  await setup(db, w);
  await asRoot();
  await db.query("UPDATE account_preferences SET library_visibility = 'club_members' WHERE user_id = ANY($1::uuid[])", [[w.U.A, w.U.B, w.U.D, w.U.E]]);
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("UPDATE club_cycles SET started_at = $2, closed_at = $3 WHERE id = $1", [w.OLD_CYCLE, day('2026-10-01'), day('2026-10-31')]);
  await db.query("UPDATE club_cycles SET started_at = $2 WHERE id = $1", [w.CYCLE, day('2026-11-01')]);
  await db.query(`INSERT INTO club_cycles(club_id, month, game_id, status, started_at, closed_at) VALUES
    ($1, '2026-07', $2, 'closed', $4, $5), ($1, '2026-08', $3, 'closed', $6, $7), ($1, '2026-09', $2, 'closed', $8, $9)`,
  [w.CLUB, G2, G3, day('2026-07-01'), day('2026-07-31'), day('2026-08-01'), day('2026-08-31'), day('2026-09-01'), day('2026-09-30')]);
  await db.query(`INSERT INTO cycle_progress_snapshots(club_id, cycle_month, game_id, user_id, status, finished_at) VALUES
    ($1, '2026-07', $2, $4, 'finished', $6), ($1, '2026-07', $2, $5, 'started', NULL),
    ($1, '2026-08', $3, $4, 'not_started', NULL), ($1, '2026-08', $3, $5, 'not_started', NULL)`,
  [w.CLUB, G2, G3, w.U.A, w.U.B, day('2026-07-10')]);
  const progress: Array<[string, string, string]> = [
    [w.U.A, G2, '2026-09-05'], [w.U.D, G2, '2026-09-04'], [w.U.E, G2, '2026-09-01'], [w.U.C, G3, '2026-08-03'],
    [w.U.A, G1, '2026-10-09'], [w.U.B, G1, '2026-10-08'], [w.U.A, G0, '2026-11-05'],
  ];
  for (const [user, game, finished] of progress)
    await db.query("INSERT INTO game_progress(user_id, game_id, status, finished_at) VALUES ($1, $2, 'finished', $3)", [user, game, day(finished)]);
  const [winner, single, , tied] = (await rows<{ id: string }>(`INSERT INTO club_comments(club_id, user_id, game_id, club_month, body, created_at) VALUES
    ($1, $2, $5, '2026-10', 'Gostei', $6), ($1, $3, $5, '2026-10', 'Achei longo', $6), ($1, $4, $5, '2026-10', 'Sem reação', $6),
    ($1, $4, $5, '2026-10', 'Empatado, mais novo', $7) RETURNING id`,
  [w.CLUB, w.U.B, w.U.C, w.U.D, G1, day('2026-10-20'), day('2026-10-21')])).map(row => row.id);
  await db.query(`INSERT INTO comment_reactions(club_id, comment_id, user_id, game_id, club_month, emoji) VALUES
    ($1, $2, $4, $7, '2026-10', '👍'), ($1, $2, $4, $7, '2026-10', '🔥'), ($1, $2, $5, $7, '2026-10', '👍'), ($1, $2, $6, $7, '2026-10', '👍'),
    ($1, $3, $4, $7, '2026-10', '👍'), ($1, $8, $4, $7, '2026-10', '👍'), ($1, $8, $6, $7, '2026-10', '👍')`,
  [w.CLUB, winner, single, w.U.A, w.U.C, w.U.B, G1, tied]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(() => teardown(db));

step('badge input: one call gives the badges the table-by-table reads give', async () => {
  await as('C');
  const fromRpc = computeClubBadges(await badgeInputFromRpc(w.CLUB));
  assert.deepEqual(fromRpc, computeClubBadges(await badgeInputTheOldWay(w.CLUB)));
  assert.deepEqual(fromRpc[w.U.A].map(badge => `${badge.kind}:${badge.month}`), ['finish_streak:2026-11', 'first_finisher:2026-11', 'first_finisher:2026-07']);
  assert.deepEqual(fromRpc[w.U.B].map(badge => `${badge.kind}:${badge.month}`), ['first_finisher:2026-10', 'comment_of_month:2026-10']);
  assert.deepEqual(fromRpc[w.U.D].map(badge => `${badge.kind}:${badge.month}`), ['first_finisher:2026-09']);
  assert.equal(fromRpc[w.U.C], undefined, 'a frozen month with nobody finished ignores later live progress');
});

step('badge input: only rows that can change a badge leave the database', async () => {
  await as('C');
  const input = await badgeInputFromRpc(w.CLUB);
  assert.deepEqual(input.progressSnapshots.map(row => `${row.cycle_month}:${row.status}`).sort(), ['2026-07:finished', '2026-08:not_started']);
  assert.ok(input.liveProgress.every(row => row.status === 'finished'));
  assert.ok(!input.liveProgress.some(row => row.user_id === w.U.E), 'banned members are not read');
  assert.deepEqual(input.comments.map(comment => comment.user_id), [w.U.B], 'only the winning comment of a closed month');
  assert.ok(input.reactions.every(reaction => reaction.comment_id === input.comments[0].id));
  assert.deepEqual(input.reactions.map(reaction => reaction.user_id).sort(), [w.U.A, w.U.B, w.U.C].sort(), 'one row per person, whatever the emoji');
});

step('badge input: someone outside the club reads nothing', async () => {
  await as('H');
  const input = await badgeInputFromRpc(w.CLUB);
  assert.deepEqual(computeClubBadges(input), {});
  assert.deepEqual(input.cycles, []);
  await as(null);
  assert.match(await failure('club_badge_input($1)', [w.CLUB]) ?? '', /permission denied/);
});

step('member list: one call, same rows and names as the two reads', async () => {
  await as('A');
  const list = await rows('SELECT user_id, role, status, name FROM club_member_list($1, true) ORDER BY user_id', [w.CLUB]);
  const memberships = await rows("SELECT user_id, role, status FROM club_memberships WHERE club_id = $1 AND status IN ('active', 'banned') ORDER BY user_id", [w.CLUB]);
  const names = new Map((await rows<{ id: string; name: string }>('SELECT id, name FROM profiles WHERE id = ANY($1::uuid[])', [memberships.map(row => row.user_id)])).map(row => [row.id, row.name]));
  assert.deepEqual(list, memberships.map(row => ({ ...row, name: names.get(row.user_id as string) ?? null })));
  assert.ok(list.some(row => row.status === 'banned'));
  assert.ok(!(await rows('SELECT status FROM club_member_list($1)', [w.CLUB])).some(row => row.status !== 'active'));
  await as('H');
  assert.deepEqual(await rows('SELECT * FROM club_member_list($1, true)', [w.CLUB]), []);
});

step('catalog projection: one call projects new games, reuses current ones and skips mappings in conflict', async () => {
  const fresh = w.id(901);
  const stale = w.id(902);
  const created = w.id(903);
  const conflicted = w.id(904);
  await asRoot();
  await db.query("INSERT INTO games(id, title) VALUES ($1, 'Atual'), ($2, 'Antigo')", [fresh, stale]);
  await db.query('INSERT INTO catalog_game_links(catalog_id, game_id, revision) VALUES ($1, $1, 3), ($2, $2, 1)', [fresh, stale]);
  await db.query("INSERT INTO games(id, title) VALUES ($1, 'Ocupado')", [conflicted]);
  await db.query('INSERT INTO catalog_game_links(catalog_id, game_id, revision) VALUES ($1, $2, 0)', [w.id(905), conflicted]);
  const payload = (id: string, title: string, revision: number) => ({ id, title, revision, genres: [], platforms: [], screenshot_urls: [] });
  await asService();
  const result = await rows<{ catalog_id: string; game: { id: string; title: string } | null }>('SELECT * FROM project_catalog_games($1::jsonb)', [JSON.stringify([
    payload(fresh, 'Atual no catálogo', 3), payload(stale, 'Antigo revisto', 2), payload(created, 'Novo', 1), payload(conflicted, 'Em conflito', 1),
  ])]);
  assert.deepEqual(result.map(row => [row.catalog_id, row.game?.id ?? null, row.game?.title ?? null]), [
    [fresh, fresh, 'Atual'],
    [stale, stale, 'Antigo revisto'],
    [created, created, 'Novo'],
    [conflicted, null, null],
  ]);
  await asRoot();
  assert.deepEqual(await rows('SELECT catalog_id, revision FROM catalog_game_links WHERE catalog_id = ANY($1::uuid[]) ORDER BY catalog_id', [[fresh, stale, created]]),
    [{ catalog_id: fresh, revision: 3 }, { catalog_id: stale, revision: 2 }, { catalog_id: created, revision: 1 }]);
  for (const key of ['A', null] as const) {
    await as(key);
    const { error } = await attempt('SELECT * FROM project_catalog_games($1::jsonb)', ['[]']);
    assert.match(error?.message ?? '', /permission denied/, String(key));
  }
});
