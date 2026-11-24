// Phase 3 (supabase/migrations/20261128010000_phase3_log_criteria_projection.sql): per-criterion
// ratings on a log, the projection of the diary onto the club progress (game_progress) and
// game_club_relations ("Nos seus clubes" on the game page).
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/phase3-log-projection.test.ts
// PHASE3_REAPPLY=1 re-applies the migration inside that transaction first (it is idempotent).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9301);
const db = connect();
const { as, asRoot, attempt, call, rows, resetLimits, step } = helpers(db, w);
// G0: active cycle game of both clubs. G1: game of CLUB's closed cycle. G2, G3: no cycle.
const [G0, G1, G2, G3] = w.GAMES;

type Progress = { status: string; rating: string | null; rating_mode: string; rating_details: Record<string, number | null> | null; started: boolean; finished: boolean };
const progress = async (user: UserKey, game: string): Promise<Progress | null> => {
  await asRoot();
  return (await rows<Progress>(
    `SELECT status, rating::text AS rating, rating_mode, rating_details, started_at IS NOT NULL AS started, finished_at IS NOT NULL AS finished
     FROM game_progress WHERE user_id = $1 AND game_id = $2`, [w.U[user], game]))[0] ?? null;
};
const finishedAt = async (user: UserKey, game: string) =>
  (await rows<{ at: Date | null }>('SELECT finished_at AS at FROM game_progress WHERE user_id = $1 AND game_id = $2', [w.U[user], game]))[0]?.at?.toISOString() ?? null;
const diaryStatus = async (user: UserKey, game: string) => {
  await asRoot();
  return (await rows<{ status: string }>('SELECT status FROM game_statuses WHERE user_id = $1 AND game_id = $2', [w.U[user], game]))[0]?.status ?? null;
};
const setStatus = async (user: UserKey, game: string, status: string) => {
  await as(user);
  await resetLimits();
  await db.query(`INSERT INTO game_statuses(user_id, game_id, status) VALUES ($1, $2, $3)
    ON CONFLICT (user_id, game_id) DO UPDATE SET status = EXCLUDED.status`, [w.U[user], game, status]);
};
const log = async (user: UserKey, game: string, extra: { played_on?: string; rating?: number | null; rating_details?: object | null; status_after?: string | null } = {}) => {
  await as(user);
  await resetLimits();
  return (await rows<{ id: string }>(
    `INSERT INTO game_logs(game_id, played_on, rating, rating_details, status_after) VALUES ($1, coalesce($2::date, current_date), $3, $4, $5) RETURNING id`,
    [game, extra.played_on ?? null, extra.rating ?? null, extra.rating_details ? JSON.stringify(extra.rating_details) : null, extra.status_after ?? null]))[0].id;
};

before(async () => {
  await setup(db, w);
  if (process.env.PHASE3_REAPPLY === '1') {
    const sql = readFileSync(new URL('../../supabase/migrations/20261128010000_phase3_log_criteria_projection.sql', import.meta.url), 'utf8');
    await db.query(sql.replace(/^\s*(BEGIN|COMMIT);/gm, ''));
  }
});
after(() => teardown(db));

step('rating_details: the five criteria, each null or 1-10 half stars', async () => {
  const id = await log('C', G2, { rating: 8, rating_details: { graphics: 9, gameplay: 7, story: null, music: 10, fun: 1 } });
  await as('C');
  await db.query("UPDATE game_logs SET rating_details = '{}' WHERE id = $1", [id]);
  for (const bad of [{ graphics: 11 }, { fun: 0 }, { story: 2.5 }, { music: '8' }, { sound: 4 }, [7]]) {
    await as('C');
    const { error } = await attempt('UPDATE game_logs SET rating_details = $2 WHERE id = $1', [id, JSON.stringify(bad)]);
    assert.equal(error?.constraint, 'game_logs_rating_details_shape', JSON.stringify(bad));
  }
  await as('D');
  const { rows: changed } = await attempt('UPDATE game_logs SET rating_details = $2 WHERE id = $1 RETURNING id', [id, '{"fun": 2}']);
  assert.equal(changed.length, 0, 'only the author edits a log');
});

step('status in the diary moves the club progress of the active cycle game', async () => {
  await setStatus('C', G0, 'want');
  assert.equal(await progress('C', G0), null, '"Quero jogar" is not progress');
  await setStatus('C', G0, 'playing');
  assert.deepEqual(await progress('C', G0), { status: 'started', rating: null, rating_mode: 'simple', rating_details: null, started: true, finished: false });
  assert.equal(await diaryStatus('C', G0), 'playing', 'the legacy sync did not answer the projection');
  await setStatus('C', G0, 'paused');
  assert.equal((await progress('C', G0))?.status, 'started');
  await setStatus('C', G0, 'finished');
  assert.deepEqual(await progress('C', G0), { status: 'finished', rating: null, rating_mode: 'simple', rating_details: null, started: true, finished: true });
  const finished = await finishedAt('C', G0);
  await setStatus('C', G0, 'completed');
  assert.equal((await progress('C', G0))?.status, 'finished');
  assert.equal(await finishedAt('C', G0), finished, '100% keeps the day it was finished');
  await setStatus('C', G0, 'abandoned');
  assert.equal((await progress('C', G0))?.status, 'finished', 'abandoned leaves the club progress alone');
  await setStatus('C', G0, 'playing');
  assert.deepEqual(await progress('C', G0), { status: 'started', rating: null, rating_mode: 'simple', rating_details: null, started: true, finished: false });
  await as('C');
  await db.query('DELETE FROM game_statuses WHERE user_id = $1 AND game_id = $2', [w.U.C, G0]);
  assert.equal((await progress('C', G0))?.status, 'started', 'removing the status keeps the club progress');
});

step('only the active cycle game of a club the person is an active member of', async () => {
  await setStatus('C', G1, 'finished');
  assert.equal(await progress('C', G1), null, 'the game of a closed cycle');
  await setStatus('C', G3, 'playing');
  assert.equal(await progress('C', G3), null, 'a game with no cycle');
  for (const user of ['E', 'F', 'G'] as const) {
    await setStatus(user, G0, 'playing');
    assert.equal(await progress(user, G0), null, `${user}: banned, stranger or left`);
  }
  await setStatus('H', G0, 'finished');
  assert.equal((await progress('H', G0))?.status, 'finished', 'a member of the other club with the same game');
  await asRoot();
  await db.query("UPDATE clubs SET archived_at = now() WHERE id = $1", [w.OTHER_CLUB]);
  await setStatus('H', G0, 'playing');
  assert.equal((await progress('H', G0))?.status, 'finished', 'an archived club is not projected');
});

step('a rated log sets the club rating from the latest rated session', async () => {
  await log('D', G0, { played_on: '2026-11-10', rating: 7, rating_details: { graphics: 8, fun: 10, story: null }, status_after: 'finished' });
  assert.deepEqual(await progress('D', G0), {
    status: 'finished', rating: '7.00', rating_mode: 'detailed', rating_details: { graphics: 8, fun: 10, story: null }, started: true, finished: true,
  });
  assert.equal(await diaryStatus('D', G0), 'finished');
  const older = await log('D', G0, { played_on: '2026-11-02', rating: 3 });
  assert.equal((await progress('D', G0))?.rating, '7.00', 'an older session does not replace a newer rating');
  await log('D', G0, { played_on: '2026-11-12' });
  assert.equal((await progress('D', G0))?.rating, '7.00', 'a session without a rating keeps it');
  await as('D');
  await db.query("UPDATE game_logs SET played_on = '2026-11-15' WHERE id = $1", [older]);
  assert.deepEqual(await progress('D', G0), { status: 'finished', rating: '3.00', rating_mode: 'simple', rating_details: null, started: true, finished: true },
    'moving a session to a later day makes it the latest');
  await as('D');
  await db.query("UPDATE game_logs SET rating = 9, rating_details = '{}' WHERE id = $1", [older]);
  assert.deepEqual(await progress('D', G0), { status: 'finished', rating: '9.00', rating_mode: 'simple', rating_details: null, started: true, finished: true },
    'empty details count as none');
});

step('a first rated log without a status starts the club progress; legacy writes do not loop', async () => {
  await log('A', G0, { rating: 6 });
  assert.deepEqual(await progress('A', G0), { status: 'started', rating: '6.00', rating_mode: 'simple', rating_details: null, started: true, finished: false });
  assert.equal(await diaryStatus('A', G0), null, 'the projection never writes back to the diary');
  await log('A', G2, { rating: 4 });
  assert.equal(await progress('A', G2), null, 'not a cycle game');
  // The old clients still write game_progress directly: the diary follows, the projection does not answer.
  await as('B');
  await db.query("INSERT INTO game_progress(user_id, game_id, status, started_at, finished_at) VALUES ($1, $2, 'finished', now(), now())", [w.U.B, G0]);
  assert.equal(await diaryStatus('B', G0), 'finished');
  assert.equal((await progress('B', G0))?.status, 'finished');
});

step('game_club_relations: cycles and open votes in every club of the caller', async () => {
  await asRoot();
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query(`INSERT INTO votes(user_id, game_id, vote_month, choice, club_id) VALUES
    ($1, $4, '2026-12', 'would_play', $5), ($2, $4, '2026-12', 'would_play', $5), ($3, $4, '2026-12', 'would_not_play', $5),
    ($1, $4, '2026-11', 'would_play', $5)`, [w.U.A, w.U.C, w.U.D, G2, w.CLUB]);
  await db.query('SET LOCAL session_replication_role = origin');
  const slug = (await rows<{ slug: string }>('SELECT slug FROM clubs WHERE id = $1', [w.CLUB]))[0].slug;
  const other = (await rows<{ slug: string }>('SELECT slug FROM clubs WHERE id = $1', [w.OTHER_CLUB]))[0].slug;
  const relations = async (user: UserKey, game: string) => {
    await as(user);
    return (await call<Array<Record<string, unknown>>>('game_club_relations($1)', [game])).map(r => `${r.kind}:${r.club_slug}:${r.month}:${r.would_play ?? '-'}`);
  };
  assert.deepEqual(await relations('C', G0), [`current:${slug}:2026-11:-`]);
  assert.deepEqual(await relations('C', G1), [`past:${slug}:2026-10:-`]);
  assert.deepEqual(await relations('C', G2), [`voting:${slug}:2026-11:2`], 'votes of the open vote only');
  assert.deepEqual(await relations('C', G3), []);
  assert.deepEqual(await relations('H', G0), [`current:${other}:2026-11:-`]);
  assert.deepEqual(await relations('H', G2), [], 'another club\'s votes are not visible');
  assert.deepEqual(await relations('F', G0), [], 'no club');
  assert.deepEqual(await relations('E', G0), [], 'banned');
  await as(null);
  assert.match((await attempt('SELECT game_club_relations($1)', [G0])).error?.message || '', /permission denied/);
});
