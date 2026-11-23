// manage_club_member 'unban' (20261126100000), the 4,000-character comment limit
// (20261126110000) and club_ranking's access rules (20261126090000).
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/member-moderation.test.ts
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pg from 'pg';

const db = new pg.Client({ connectionString: process.env.LOCAL_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54382/postgres' });
const id = (n: number) => `00000000-0000-4000-9100-${String(n).padStart(12, '0')}`;
// A owner, B admin, C member, D banned member, E banned admin, F stranger, G member.
const U = { A: id(1), B: id(2), C: id(3), D: id(4), E: id(5), F: id(6), G: id(7) };
const SESSION = Object.fromEntries(Object.entries(U).map(([k], i) => [k, id(301 + i)])) as Record<keyof typeof U, string>;
const CLUB = id(101);
const GAMES = [id(201), id(202), id(203)];
const LONG_COMMENT = id(401);

async function as(key: keyof typeof U | null) {
  await db.query('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
    key ? JSON.stringify({ sub: U[key], role: 'authenticated', session_id: SESSION[key], aal: 'aal1' }) : '',
  ]);
  await db.query(key ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
}
async function attempt(sql: string, params: unknown[] = []) {
  await db.query('SAVEPOINT attempt');
  try {
    const result = await db.query(sql, params);
    await db.query('RELEASE SAVEPOINT attempt');
    return { error: null, rows: result.rows };
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT attempt');
    return { error: error as pg.DatabaseError, rows: [] };
  }
}
const manage = (target: keyof typeof U, action: string) =>
  attempt('SELECT manage_club_member($1, $2, $3)', [CLUB, U[target], action]);
async function membership(key: keyof typeof U) {
  await db.query('RESET ROLE');
  return (await db.query('SELECT role, status FROM club_memberships WHERE club_id = $1 AND user_id = $2', [CLUB, U[key]])).rows[0];
}
function step(name: string, body: () => Promise<void>) {
  test(name, async () => {
    await db.query('SAVEPOINT step');
    try {
      await body();
    } finally {
      await db.query('ROLLBACK TO SAVEPOINT step');
    }
  });
}

before(async () => {
  await db.connect();
  await db.query('BEGIN');
  await db.query('SET LOCAL session_replication_role = replica');
  for (const [key, uid] of Object.entries(U)) {
    await db.query("INSERT INTO auth.users(id, email, aud, role) VALUES ($1, $2, 'authenticated', 'authenticated')", [uid, `moderation-${key.toLowerCase()}@local.test`]);
    await db.query("INSERT INTO public.profiles(id, name, updated_at) VALUES ($1, $2, '2000-01-01')", [uid, `Moderation ${key}`]);
    await db.query('INSERT INTO auth.sessions(id, user_id) VALUES ($1, $2)', [SESSION[key as keyof typeof U], uid]);
    await db.query("INSERT INTO public.account_preferences(user_id, library_visibility) VALUES ($1, 'club_members')", [uid]);
  }
  await db.query("INSERT INTO public.clubs(id, name, slug) VALUES ($1, 'Moderation', 'moderation-test')", [CLUB]);
  await db.query('INSERT INTO public.club_settings(club_id) VALUES ($1)', [CLUB]);
  await db.query(`INSERT INTO public.club_memberships(club_id, user_id, role, status) VALUES
    ($1, $2, 'owner', 'active'), ($1, $3, 'admin', 'active'), ($1, $4, 'member', 'active'),
    ($1, $5, 'member', 'banned'), ($1, $6, 'admin', 'banned'), ($1, $7, 'member', 'active')`,
  [CLUB, U.A, U.B, U.C, U.D, U.E, U.G]);
  for (const [n, game] of GAMES.entries()) await db.query('INSERT INTO public.games(id, title) VALUES ($1, $2)', [game, `Moderation game ${n}`]);
  // 2026-10 closed with a snapshot, 2026-11 open with votes for 2026-12.
  await db.query(`INSERT INTO public.club_cycles(club_id, month, game_id, status, started_at, ends_at) VALUES
    ($1, '2026-10', $2, 'closed', now() - interval '40 days', now() - interval '10 days'),
    ($1, '2026-11', $3, 'active', now() - interval '10 days', now() + interval '20 days')`, [CLUB, GAMES[0], GAMES[1]]);
  await db.query(`INSERT INTO public.ranking_snapshots(club_id, voting_month, target_month, game_id, position, vote_count, completed_count,
      voter_ids, completed_user_ids, playtime_points, rating_multiplier, total_points, would_play_count, would_not_play_count,
      would_play_user_ids, would_not_play_user_ids)
    VALUES ($1, '2026-10', '2026-11', $2, 1, 2, 0, $3, '{}', 1, 0.5, 1, 1, 1, $4, $5)`,
  [CLUB, GAMES[1], [U.A, U.C], [U.A], [U.C]]);
  await db.query(`INSERT INTO public.votes(club_id, user_id, game_id, vote_month, choice, reason, reason_text) VALUES
    ($1, $2, $4, '2026-12', 'would_play', NULL, NULL), ($1, $3, $4, '2026-12', 'would_not_play', 'other', 'sem tempo'),
    ($1, $5, $6, '2026-12', 'would_play', NULL, NULL)`, [CLUB, U.A, U.C, GAMES[2], U.G, GAMES[0]]);
  await db.query("INSERT INTO public.game_progress(user_id, game_id, status) VALUES ($1, $2, 'finished')", [U.G, GAMES[2]]);
  // Written under the previous 10,000-character trigger: whitespace padding around 3,000 characters.
  await db.query(`INSERT INTO public.club_comments(id, club_id, user_id, game_id, club_month, body)
    VALUES ($1, $2, $3, $4, '2026-11', $5)`, [LONG_COMMENT, CLUB, U.C, GAMES[1], `${' '.repeat(3000)}${'x'.repeat(3000)}`]);
  await db.query('SET LOCAL session_replication_role = origin');
});
after(async () => {
  await db.query('ROLLBACK').catch(() => undefined);
  await db.end();
});

step('admin unbans a banned member: membership becomes removed and the action is audited', async () => {
  await as('B');
  const { error } = await manage('D', 'unban');
  assert.equal(error, null);
  assert.deepEqual(await membership('D'), { role: 'member', status: 'removed' });
  const audit = (await db.query("SELECT actor_id, payload FROM club_audit_events WHERE club_id = $1 AND action = 'member.unban'", [CLUB])).rows;
  assert.deepEqual(audit, [{ actor_id: U.B, payload: { user_id: U.D } }]);
});

step('only the owner unbans someone banned as admin; members and strangers cannot unban', async () => {
  await as('B');
  assert.match((await manage('E', 'unban')).error?.message || '', /Action not permitted/);
  await as('C');
  assert.match((await manage('D', 'unban')).error?.message || '', /Action not permitted/);
  await as('F');
  assert.match((await manage('D', 'unban')).error?.message || '', /Membership required/);
  assert.deepEqual(await membership('D'), { role: 'member', status: 'banned' });
  await as('A');
  assert.equal((await manage('E', 'unban')).error, null);
  assert.deepEqual(await membership('E'), { role: 'admin', status: 'removed' });
});

step('unban requires a banned membership; it never reactivates anyone', async () => {
  await as('A');
  assert.match((await manage('C', 'unban')).error?.message || '', /Membership required/);
  assert.deepEqual(await membership('C'), { role: 'member', status: 'active' });
  assert.equal((await manage('D', 'unban')).error, null);
  await as('A');
  assert.match((await manage('D', 'unban')).error?.message || '', /Membership required/, 'second unban finds no ban');
});

step('previous actions keep their rules (ban, role change, leave, transfer guard)', async () => {
  await as('B');
  assert.equal((await manage('C', 'banned')).error, null);
  assert.deepEqual(await membership('C'), { role: 'member', status: 'banned' });
  await as('B');
  assert.match((await manage('A', 'banned')).error?.message || '', /Action not permitted/);
  assert.match((await manage('G', 'admin')).error?.message || '', /Action not permitted/, 'only the owner changes roles');
  await as('A');
  assert.equal((await manage('G', 'admin')).error, null);
  assert.deepEqual(await membership('G'), { role: 'admin', status: 'active' });
  await as('A');
  assert.match((await manage('A', 'leave')).error?.message || '', /Action not permitted/, 'the owner cannot leave');
  await as('G');
  assert.equal((await manage('G', 'leave')).error, null);
  assert.deepEqual(await membership('G'), { role: 'admin', status: 'left' });
  await as(null);
  assert.match((await manage('C', 'unban')).error?.message || '', /permission denied/);
});

step('comments: 4,000 characters accepted, 4,001 refused even when it is only padding', async () => {
  await as('C');
  const insert = (body: string) => attempt(
    "INSERT INTO club_comments(club_id, user_id, game_id, club_month, body) VALUES ($1, $2, $3, '2026-11', $4)", [CLUB, U.C, GAMES[1], body]);
  assert.equal((await insert('a'.repeat(4000))).error, null);
  assert.match((await insert('a'.repeat(4001))).error?.message || '', /Invalid comment/);
  assert.match((await insert(`${'a'.repeat(3990)}${' '.repeat(11)}`)).error?.message || '', /Invalid comment/);
  assert.match((await insert('   ')).error?.message || '', /Invalid comment|club_comments_body_check/);
});

step('comments written under the old limit stay valid; editing them applies the new limit', async () => {
  await as('C');
  const touched = await attempt('UPDATE club_comments SET updated_at = now() WHERE id = $1 RETURNING id', [LONG_COMMENT]);
  assert.equal(touched.error, null);
  assert.equal(touched.rows.length, 1);
  const edited = await attempt('UPDATE club_comments SET body = body || $2 WHERE id = $1', [LONG_COMMENT, 'y']);
  assert.match(edited.error?.message || '', /Invalid comment/);
  assert.equal((await attempt('UPDATE club_comments SET body = $2 WHERE id = $1', [LONG_COMMENT, 'editado'])).error, null);
});

step('club_ranking: anon cannot call it, strangers get nothing, members get live and frozen rankings', async () => {
  await as(null);
  assert.match((await attempt("SELECT club_ranking($1, '2026-12')", [CLUB])).error?.message || '', /permission denied/);
  await as('F');
  const stranger = await attempt("SELECT club_ranking($1, '2026-12') AS r", [CLUB]);
  assert.deepEqual(stranger.rows[0].r.items, []);
  await as('C');
  assert.match((await attempt("SELECT club_ranking($1, '2026-13')", [CLUB])).error?.message || '', /Invalid ranking month/);
  const live = (await db.query("SELECT club_ranking($1, '2026-12') AS r", [CLUB])).rows[0].r;
  assert.equal(live.mode, 'live');
  assert.deepEqual(live.items.map((i: { game: { id: string }; points: number }) => [i.game.id, i.points]), [[GAMES[0], 1], [GAMES[2], 0]]);
  const contested = live.items[1];
  assert.equal(contested.my_choice, 'would_not_play');
  assert.equal(contested.my_reason, 'other');
  assert.equal(contested.my_reason_text, 'sem tempo');
  assert.deepEqual(contested.would_not_play.map((p: { id: string; reason: string; reasonText: string }) => [p.id, p.reason, p.reasonText]), [[U.C, 'other', 'sem tempo']]);
  assert.deepEqual(live.items[0].completed_by.map((p: { id: string }) => p.id), []);
  assert.deepEqual(contested.completed_by.map((p: { id: string }) => p.id), [U.G]);
  const frozen = (await db.query("SELECT club_ranking($1, '2026-11') AS r", [CLUB])).rows[0].r;
  assert.equal(frozen.mode, 'snapshot');
  assert.equal(frozen.items.length, 1);
  assert.equal(frozen.items[0].my_choice, 'would_not_play');
  assert.deepEqual(frozen.items[0].voters.map((p: { id: string }) => p.id), [U.A, U.C]);
  // A banned person reads nothing, like any non-member.
  await as('D');
  assert.deepEqual((await db.query("SELECT club_ranking($1, '2026-12') AS r", [CLUB])).rows[0].r.items, []);
});
