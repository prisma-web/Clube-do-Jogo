// Policy regression for the RLS/payload/privacy migrations of 2026-11-26.
//
// Runs against the local stack only (postgresql://…@127.0.0.1:54382, after `npm run db:local`)
// inside one transaction that is always rolled back, so it never leaves data behind:
//   npx tsx --test tests/sql/policy-regression.test.ts
//
// 1. Equivalence: for every club/library policy rewritten in 20261126010000_rls_club_scope.sql,
//    the previous predicate (club_role(...)/can_read_library(...), kept below verbatim) and the
//    live predicate from pg_policies must agree on every candidate row for every scenario user
//    (owner, admin, member, ex-member, member of an archived club only, stranger, unassured
//    MFA session, revoked session, global admin).
// 2. End-to-end RLS reads/writes as `authenticated` with positive and negative cases.
// 3. Payload limits, profile privacy, vote rules, api_gate and session-assured RPCs.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pg from 'pg';

const db = new pg.Client({ connectionString: process.env.LOCAL_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54382/postgres' });

const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;
const U = { A: id(1), B: id(2), C: id(3), D: id(4), E: id(5), F: id(6), G: id(7) };
const CLUB = { A: id(101), B: id(102), X: id(103) };
const GAMES = [id(201), id(202), id(203), id(204), id(205)];
const SESSION = Object.fromEntries(Object.entries(U).map(([k, v], i) => [k, id(301 + i)])) as Record<keyof typeof U, string>;
const COMMENT = { A: id(401), B: id(402) };
const REVOKED_SESSION = id(399);

type Scenario = { name: string; sub: string; session: string; aal: 'aal1' | 'aal2' };
const scenarios: Scenario[] = [
  { name: 'A owner of club A, admin of club B', sub: U.A, session: SESSION.A, aal: 'aal1' },
  { name: 'B owner of club B', sub: U.B, session: SESSION.B, aal: 'aal1' },
  { name: 'C member of A, left B', sub: U.C, session: SESSION.C, aal: 'aal1' },
  { name: 'D member of archived club only', sub: U.D, session: SESSION.D, aal: 'aal1' },
  { name: 'E member of A with MFA but aal1', sub: U.E, session: SESSION.E, aal: 'aal1' },
  { name: 'E member of A with MFA and aal2', sub: U.E, session: SESSION.E, aal: 'aal2' },
  { name: 'F banned from A', sub: U.F, session: SESSION.F, aal: 'aal1' },
  { name: 'G global admin, no club', sub: U.G, session: SESSION.G, aal: 'aal1' },
  { name: 'A with a revoked session', sub: U.A, session: REVOKED_SESSION, aal: 'aal1' },
];

// Predicates as they were before 20261126010000 (from pg_policies on the local stack).
const legacy: Array<{ table: string; policy: string; kind: 'qual' | 'with_check'; expr: string }> = [
  { table: 'votes', policy: 'club_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL' },
  { table: 'votes', policy: 'vote_insert', kind: 'with_check', expr: 'user_id = auth.uid() AND club_role(club_id) IS NOT NULL' },
  { table: 'votes', policy: 'vote_update', kind: 'qual', expr: 'user_id = auth.uid() AND club_role(club_id) IS NOT NULL' },
  { table: 'votes', policy: 'vote_update', kind: 'with_check', expr: 'user_id = auth.uid() AND club_role(club_id) IS NOT NULL' },
  { table: 'votes', policy: 'vote_delete', kind: 'qual', expr: 'user_id = auth.uid() AND club_role(club_id) IS NOT NULL' },
  { table: 'comment_reactions', policy: 'club_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL' },
  { table: 'comment_reactions', policy: 'reaction_delete', kind: 'qual', expr: 'user_id = auth.uid() AND club_role(club_id) IS NOT NULL' },
  { table: 'comment_reactions', policy: 'reaction_insert', kind: 'with_check', expr: 'user_id = auth.uid() AND club_role(club_id) IS NOT NULL AND EXISTS (SELECT 1 FROM club_comments c WHERE c.id = comment_reactions.comment_id AND c.club_id = comment_reactions.club_id)' },
  { table: 'club_comments', policy: 'club_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.user_id = auth.uid() AND b.blocked_user_id = club_comments.user_id)' },
  { table: 'club_comments', policy: 'comment_insert', kind: 'with_check', expr: 'user_id = auth.uid() AND club_role(club_id) IS NOT NULL' },
  { table: 'club_comments', policy: 'comment_update', kind: 'qual', expr: 'user_id = auth.uid() AND club_role(club_id) IS NOT NULL' },
  { table: 'club_comments', policy: 'comment_update', kind: 'with_check', expr: 'user_id = auth.uid() AND club_role(club_id) IS NOT NULL' },
  { table: 'club_comments', policy: 'comment_delete', kind: 'qual', expr: "(user_id = auth.uid() OR club_role(club_id) = ANY (ARRAY['admin', 'owner'])) AND club_role(club_id) IS NOT NULL" },
  { table: 'club_memberships', policy: 'member_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL OR user_id = auth.uid()' },
  { table: 'club_cycles', policy: 'cycle_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL' },
  { table: 'ranking_snapshots', policy: 'club_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL' },
  { table: 'club_rewards', policy: 'club_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL' },
  { table: 'club_settings', policy: 'settings_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL' },
  { table: 'club_settings', policy: 'settings_update', kind: 'qual', expr: "club_role(club_id) = ANY (ARRAY['admin', 'owner'])" },
  { table: 'club_settings', policy: 'settings_update', kind: 'with_check', expr: "club_role(club_id) = ANY (ARRAY['admin', 'owner'])" },
  { table: 'clubs', policy: 'club_read', kind: 'qual', expr: 'club_role(id) IS NOT NULL' },
  { table: 'cycle_progress_snapshots', policy: 'club_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL' },
  { table: 'club_cycle_events', policy: 'club_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL' },
  { table: 'club_boosts', policy: 'boost_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL' },
  { table: 'club_theme_licenses', policy: 'licenses_read', kind: 'qual', expr: 'club_role(club_id) IS NOT NULL' },
  { table: 'club_audit_events', policy: 'audit_read', kind: 'qual', expr: "club_role(club_id) = ANY (ARRAY['admin', 'owner'])" },
  { table: 'club_cycle_changes', policy: 'changes_read', kind: 'qual', expr: "club_role(club_id) = ANY (ARRAY['owner', 'admin'])" },
  { table: 'club_invites', policy: 'invite_read', kind: 'qual', expr: "club_role(club_id) = ANY (ARRAY['admin', 'owner'])" },
  { table: 'club_reports', policy: 'report_create', kind: 'with_check', expr: 'reporter_id = auth.uid() AND club_role(club_id) IS NOT NULL' },
  { table: 'club_reports', policy: 'report_read', kind: 'qual', expr: "reporter_id = auth.uid() OR club_role(club_id) = ANY (ARRAY['admin', 'owner'])" },
  { table: 'club_reports', policy: 'reports_resolve', kind: 'qual', expr: "club_role(club_id) = ANY (ARRAY['owner', 'admin'])" },
  { table: 'club_reports', policy: 'reports_resolve', kind: 'with_check', expr: "club_role(club_id) = ANY (ARRAY['owner', 'admin'])" },
  { table: 'checkout_orders', policy: 'orders_read', kind: 'qual', expr: "buyer_id = auth.uid() OR club_role(club_id) = 'owner'" },
  ...['backlogs', 'game_progress', 'favorite_games', 'completed_games', 'user_platforms'].map(table => (
    { table, policy: 'personal_read', kind: 'qual' as const, expr: 'can_read_library(user_id)' })),
];

async function asUser(s: Pick<Scenario, 'sub' | 'session' | 'aal'> | null) {
  await db.query('RESET ROLE');
  await db.query("SELECT set_config('request.jwt.claim.sub', '', true)");
  await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
    s ? JSON.stringify({ sub: s.sub, role: 'authenticated', session_id: s.session, aal: s.aal }) : '',
  ]);
  await db.query(s ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
}
const asScenario = (key: keyof typeof U, aal: 'aal1' | 'aal2' = 'aal1') => asUser({ sub: U[key], session: SESSION[key], aal });
async function asPostgres() {
  await db.query('RESET ROLE');
}
async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await db.query(sql, params)).rows as T[];
}
async function ids(sql: string, params: unknown[] = []) {
  return (await rows<{ v: string }>(sql, params)).map(r => r.v).sort();
}
// Runs `sql` in a savepoint and returns the Postgres error (or null), leaving the transaction usable.
async function attempt(sql: string, params: unknown[] = []) {
  await db.query('SAVEPOINT attempt');
  try {
    await db.query(sql, params);
    await db.query('RELEASE SAVEPOINT attempt');
    return null;
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT attempt');
    if (process.env.DEBUG_SQL) console.error('attempt failed:', sql.slice(0, 80), (error as Error).message);
    return error as pg.DatabaseError;
  }
}

before(async () => {
  await db.connect();
  await db.query('BEGIN');
  await db.query('SET LOCAL session_replication_role = replica'); // seed without triggers
  const users = Object.entries(U);
  for (const [key, uid] of users) {
    await db.query("INSERT INTO auth.users(id, email, aud, role) VALUES ($1, $2, 'authenticated', 'authenticated')", [uid, `policy-${key.toLowerCase()}@local.test`]);
    await db.query("INSERT INTO public.profiles(id, name, updated_at) VALUES ($1, $2, '2000-01-01')", [uid, `Policy ${key}`]);
    await db.query('INSERT INTO auth.sessions(id, user_id) VALUES ($1, $2)', [SESSION[key as keyof typeof U], uid]);
  }
  await db.query("INSERT INTO auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at) VALUES (gen_random_uuid(), $1, 'policy', 'totp', 'verified', now(), now())", [U.E]);
  await db.query("INSERT INTO public.user_roles(user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'", [U.G]);
  await db.query(`INSERT INTO public.clubs(id, name, slug, archived_at) VALUES
    ($1, 'Policy A', 'policy-reg-a', NULL), ($2, 'Policy B', 'policy-reg-b', NULL), ($3, 'Policy X', 'policy-reg-x', now())`, [CLUB.A, CLUB.B, CLUB.X]);
  await db.query('INSERT INTO public.club_settings(club_id) VALUES ($1), ($2), ($3)', [CLUB.A, CLUB.B, CLUB.X]);
  await db.query(`INSERT INTO public.club_memberships(club_id, user_id, role, status) VALUES
    ($1, $4, 'owner', 'active'), ($1, $6, 'member', 'active'), ($1, $8, 'member', 'active'), ($1, $9, 'member', 'banned'),
    ($2, $5, 'owner', 'active'), ($2, $4, 'admin', 'active'), ($2, $6, 'member', 'left'),
    ($3, $7, 'owner', 'active')`, [CLUB.A, CLUB.B, CLUB.X, U.A, U.B, U.C, U.D, U.E, U.F]);
  await db.query(`INSERT INTO public.account_preferences(user_id, library_visibility) VALUES
    ($1, 'club_members'), ($2, 'private'), ($3, 'club_members'), ($4, 'club_members'), ($5, 'club_members'), ($6, 'club_members')`,
  [U.A, U.B, U.C, U.D, U.E, U.F]);
  await db.query('INSERT INTO public.user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [U.C, U.A]);
  for (const [n, game] of GAMES.entries()) await db.query('INSERT INTO public.games(id, title) VALUES ($1, $2)', [game, `Policy game ${n}`]);
  await db.query("INSERT INTO public.club_cycles(club_id, month, status) VALUES ($1, '2026-11', 'active'), ($2, '2026-11', 'active'), ($3, '2026-11', 'active')", [CLUB.A, CLUB.B, CLUB.X]);
  for (const club of [CLUB.A, CLUB.B, CLUB.X]) {
    for (const user of Object.values(U)) {
      await db.query("INSERT INTO public.votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-10', 'would_play')", [club, user, GAMES[0]]);
    }
  }
  await db.query("INSERT INTO public.club_comments(id, club_id, user_id, game_id, club_month, body) VALUES ($1, $2, $3, $5, '2026-11', 'a'), ($4, $6, $7, $5, '2026-11', 'b')",
    [COMMENT.A, CLUB.A, U.A, COMMENT.B, GAMES[0], CLUB.B, U.B]);
  for (const user of Object.values(U)) {
    await db.query("INSERT INTO public.game_progress(user_id, game_id, status) VALUES ($1, $2, 'finished')", [user, GAMES[0]]);
  }
  await db.query('SET LOCAL session_replication_role = origin');
});

// Each test runs in its own savepoint, rolled back afterwards, so tests stay independent.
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

after(async () => {
  await db.query('ROLLBACK').catch(() => undefined);
  await db.end();
});

step('rewritten policies match the previous club_role/can_read_library predicates for every scenario', async () => {
  await asPostgres();
  const live = await rows<{ tablename: string; policyname: string; qual: string | null; with_check: string | null }>(
    "SELECT tablename, policyname, qual, with_check FROM pg_policies WHERE schemaname = 'public'");
  const clubs = [CLUB.A, CLUB.B, CLUB.X, id(199), null];
  const users = [...Object.values(U), id(99), null];
  const comments = [COMMENT.A, COMMENT.B, id(499)];
  const values = clubs.flatMap(c => users.flatMap(u => comments.map(m => [c, u, m])));
  const candidates = `(SELECT v.c::uuid AS club_id, v.c::uuid AS id, v.u::uuid AS user_id, v.u::uuid AS buyer_id,
      v.u::uuid AS reporter_id, v.m::uuid AS comment_id FROM jsonb_to_recordset($1::jsonb) AS v(c text, u text, m text))`;
  const payload = JSON.stringify(values.map(([c, u, m]) => ({ c, u, m })));
  let checked = 0;
  for (const scenario of scenarios) {
    for (const item of legacy) {
      const current = live.find(p => p.tablename === item.table && p.policyname === item.policy);
      assert.ok(current, `policy ${item.table}.${item.policy} exists`);
      const expr = item.kind === 'qual' ? current.qual : current.with_check;
      assert.ok(expr, `${item.table}.${item.policy} has a ${item.kind}`);
      assert.ok(!/club_role\(|can_read_library\(/.test(expr), `${item.table}.${item.policy} no longer calls club_role/can_read_library per row`);
      await asUser(scenario);
      const [result] = await rows<{ diff: number; allowed: number; total: number }>(
        `SELECT count(*) FILTER (WHERE coalesce((${item.expr}), false) IS DISTINCT FROM coalesce((${expr}), false))::int AS diff,
                count(*) FILTER (WHERE coalesce((${expr}), false))::int AS allowed, count(*)::int AS total
         FROM ${candidates} AS ${item.table}`, [payload]);
      assert.equal(result.diff, 0, `${scenario.name}: ${item.table}.${item.policy} (${item.kind}) differs on ${result.diff}/${result.total} rows`);
      checked += result.total;
    }
  }
  assert.ok(checked > 10000);
});

step('club data: members read their clubs only; archived clubs, unassured and revoked sessions read nothing', async () => {
  await asScenario('A');
  assert.deepEqual(await ids('SELECT id::text v FROM clubs WHERE id = ANY($1)', [Object.values(CLUB)]), [CLUB.A, CLUB.B].sort());
  assert.equal((await rows('SELECT 1 FROM club_memberships WHERE club_id = ANY($1)', [Object.values(CLUB)])).length, 7);
  assert.deepEqual(await ids('SELECT DISTINCT club_id::text v FROM votes WHERE club_id = ANY($1)', [Object.values(CLUB)]), [CLUB.A, CLUB.B].sort());

  await asScenario('B');
  assert.deepEqual(await ids('SELECT id::text v FROM clubs WHERE id = ANY($1)', [Object.values(CLUB)]), [CLUB.B]);
  assert.equal((await rows('SELECT 1 FROM votes WHERE club_id = $1', [CLUB.A])).length, 0);
  assert.equal((await rows('SELECT 1 FROM club_comments WHERE club_id = $1', [CLUB.A])).length, 0);
  assert.equal((await rows('SELECT 1 FROM club_settings WHERE club_id = $1', [CLUB.A])).length, 0);
  const foreignComment = await attempt("INSERT INTO club_comments(club_id, user_id, game_id, club_month, body) VALUES ($1, $2, $3, '2026-11', 'x')", [CLUB.A, U.B, GAMES[0]]);
  assert.ok(foreignComment, 'B cannot comment in club A');
  const foreignSettings = await rows('UPDATE club_settings SET member_invites = false WHERE club_id = $1 RETURNING 1', [CLUB.A]);
  assert.equal(foreignSettings.length, 0, 'B cannot update club A settings');

  await asScenario('C'); // left club B: sees A plus own B membership row
  assert.deepEqual(await ids('SELECT id::text v FROM clubs WHERE id = ANY($1)', [Object.values(CLUB)]), [CLUB.A]);
  assert.equal((await rows('SELECT 1 FROM club_memberships WHERE club_id = ANY($1)', [Object.values(CLUB)])).length, 5);

  await asScenario('D'); // only member of an archived club
  assert.equal((await rows('SELECT 1 FROM clubs WHERE id = ANY($1)', [Object.values(CLUB)])).length, 0);
  assert.equal((await rows('SELECT 1 FROM votes WHERE club_id = $1', [CLUB.X])).length, 0);

  await asScenario('E', 'aal1'); // verified TOTP factor but aal1 token
  assert.equal((await rows('SELECT 1 FROM club_memberships')).length, 0);
  assert.equal((await rows('SELECT 1 FROM votes WHERE club_id = $1', [CLUB.A])).length, 0);
  await asScenario('E', 'aal2');
  assert.ok((await rows('SELECT 1 FROM votes WHERE club_id = $1', [CLUB.A])).length > 0);

  await asUser({ sub: U.A, session: REVOKED_SESSION, aal: 'aal1' });
  assert.equal((await rows('SELECT 1 FROM clubs')).length, 0);

  await asScenario('C');
  assert.equal((await rows('DELETE FROM club_comments WHERE id = $1 RETURNING 1', [COMMENT.A])).length, 0, 'member C cannot delete A comment');
});

step('libraries: own rows, opted-in co-members only, blocks in both directions', async () => {
  const progressOf = async (owner: string) => (await rows('SELECT 1 FROM game_progress WHERE user_id = $1', [owner])).length;
  await asScenario('A');
  assert.equal(await progressOf(U.A), 1, 'own library');
  assert.equal(await progressOf(U.E), 1, 'co-member who opted in');
  assert.equal(await progressOf(U.B), 0, 'co-member with a private library');
  assert.equal(await progressOf(U.C), 0, 'C blocked A');
  assert.equal(await progressOf(U.F), 0, 'banned from the shared club');
  assert.equal(await progressOf(U.D), 0, 'no shared club');
  await asScenario('C');
  assert.equal(await progressOf(U.A), 0, 'the blocker cannot read the blocked user either');
  assert.equal(await progressOf(U.E), 1);
  await asScenario('G');
  assert.equal(await progressOf(U.A), 0, 'global admin role does not open libraries');
});

step('profiles and roles: self, co-members (any membership status) and global admins only', async () => {
  const visible = async () => ids('SELECT id::text v FROM profiles WHERE id = ANY($1)', [Object.values(U)]);
  await asScenario('B');
  assert.deepEqual(await visible(), [U.A, U.B, U.C].sort(), 'B sees members of B, including C who left');
  await asScenario('A');
  assert.deepEqual(await visible(), [U.A, U.B, U.C, U.E, U.F].sort());
  await asScenario('D');
  assert.deepEqual(await visible(), [U.D], 'archived club shares nothing');
  await asScenario('G');
  assert.deepEqual(await visible(), Object.values(U).sort(), 'global admin');
  await asScenario('A');
  assert.equal((await rows('SELECT 1 FROM user_roles WHERE user_id = ANY($1)', [Object.values(U)])).length,
    (await rows('SELECT 1 FROM user_roles WHERE user_id = $1', [U.A])).length, 'A sees only its own role row');
  await asScenario('G');
  assert.ok((await rows('SELECT 1 FROM user_roles WHERE user_id = $1', [U.G])).length === 1);
  assert.equal((await rows('SELECT 1 FROM user_roles WHERE user_id <> $1', [U.G])).length > 0, true, 'admin sees all roles');
});

step('payload limits and server-owned profile timestamp', async () => {
  await asScenario('A');
  const longBio = await attempt('UPDATE profiles SET bio = $1 WHERE id = $2', ['x'.repeat(1001), U.A]);
  assert.equal(longBio?.code, '23514');
  const badAvatar = await attempt("UPDATE profiles SET avatar_url = 'javascript:alert(1)' WHERE id = $1", [U.A]);
  assert.equal(badAvatar?.code, '23514');
  assert.equal(await attempt("UPDATE profiles SET name = 'Policy A2', avatar_url = 'https://images.igdb.com/a.jpg' WHERE id = $1", [U.A]), null);
  await asPostgres(); // updated_at is not a member-readable column
  const [profile] = await rows<{ fresh: boolean }>("SELECT updated_at > '2001-01-01' AS fresh FROM profiles WHERE id = $1", [U.A]);
  assert.equal(profile.fresh, true, 'updated_at is set by the trigger');
  await asScenario('A');

  const badRating = await attempt(`UPDATE game_progress SET rating_mode = 'detailed', rating_details = '{"fun":"x"}' WHERE user_id = $1`, [U.A]);
  assert.equal(badRating?.code, '23514');
  assert.equal(await attempt(`UPDATE game_progress SET rating_mode = 'detailed', rating_details = '{"fun":8,"story":null}' WHERE user_id = $1`, [U.A]), null);

  await asPostgres();
  await db.query("INSERT INTO user_platforms(user_id, igdb_platform_id, name) SELECT $1, g, 'P' || g FROM generate_series(1, 99) g", [U.A]);
  await asScenario('A');
  assert.equal(await attempt("INSERT INTO user_platforms(user_id, igdb_platform_id, name) VALUES ($1, 100, 'P100')", [U.A]), null);
  const overCap = await attempt("INSERT INTO user_platforms(user_id, igdb_platform_id, name) VALUES ($1, 101, 'P101')", [U.A]);
  assert.equal(overCap?.message, 'platform_limit_reached');
  await asScenario('B');
  const badLogo = await attempt("INSERT INTO user_platforms(user_id, igdb_platform_id, name, logo_url) VALUES ($1, 102, 'P', 'http://x')", [U.B]);
  assert.equal(badLogo?.code, '23514');
  await asScenario('A');

  const bigImage = 'data:image/png;base64,' + 'A'.repeat(1_500_001);
  const tooLarge = await attempt('INSERT INTO game_notes(user_id, game_id, body, image_data_url) VALUES ($1, $2, $3, $4)', [U.A, GAMES[0], 'x', bigImage]);
  assert.equal(tooLarge?.message, 'note_image_too_large');
  const notImage = await attempt("INSERT INTO game_notes(user_id, game_id, body, image_data_url) VALUES ($1, $2, 'x', 'data:text/html;base64,AA')", [U.A, GAMES[0]]);
  assert.equal(notImage?.message, 'note_image_invalid');
  assert.equal(await attempt("INSERT INTO game_notes(user_id, game_id, body, image_data_url) VALUES ($1, $2, 'x', 'data:image/png;base64,AA')", [U.A, GAMES[0]]), null);

  await asPostgres();
  await db.query('INSERT INTO auth.users(id, email, raw_user_meta_data) VALUES ($1, $2, $3)', [id(8), 'policy-h@local.test', JSON.stringify({ name: 'n'.repeat(300), avatar_url: 'javascript:alert(1)' })]);
  const [signup] = await rows<{ len: number; avatar: string | null }>('SELECT char_length(name) AS len, avatar_url AS avatar FROM profiles WHERE id = $1', [id(8)]);
  assert.deepEqual(signup, { len: 100, avatar: null }, 'signup metadata is clamped and the avatar dropped');
});

step('vote cap counts only would_play and errors are machine-readable', async () => {
  await asScenario('A');
  const vote = (game: string, choice: string, month = '2026-12') => attempt(
    'INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, $4, $5)', [CLUB.A, U.A, game, month, choice]);
  assert.equal(await vote(GAMES[0], 'would_not_play'), null);
  assert.equal(await vote(GAMES[1], 'would_not_play'), null);
  assert.equal(await vote(GAMES[2], 'would_play'), null);
  assert.equal(await vote(GAMES[3], 'would_play'), null);
  assert.equal(await vote(GAMES[4], 'would_play'), null, 'three would_play despite two would_not_play');
  const flip = await attempt("UPDATE votes SET choice = 'would_play' WHERE club_id = $1 AND user_id = $2 AND game_id = $3 AND vote_month = '2026-12'", [CLUB.A, U.A, GAMES[0]]);
  assert.equal(flip?.message, 'vote_limit_reached');
  assert.equal(flip?.code, 'P0001');
  assert.equal(flip?.detail, '3');
  assert.equal(await attempt("UPDATE votes SET choice = 'would_not_play' WHERE club_id = $1 AND user_id = $2 AND game_id = $3 AND vote_month = '2026-12'", [CLUB.A, U.A, GAMES[4]]), null);
  const closed = await vote(GAMES[1], 'would_play', '2027-03');
  assert.equal(closed?.message, 'cycle_closed');
  assert.equal(closed?.code, 'P0001');
  await asScenario('B');
  const outsider = await attempt("INSERT INTO votes(club_id, user_id, game_id, vote_month, choice) VALUES ($1, $2, $3, '2026-12', 'would_play')", [CLUB.A, U.B, GAMES[0]]);
  assert.equal(outsider?.code, '42501');
});

step('api_gate, bucket allowlist, session-assured RPCs and anon function privileges', async () => {
  await asScenario('A');
  assert.equal((await rows<{ v: string }>("SELECT api_gate('catalog') v"))[0].v, 'ok');
  assert.equal((await rows<{ v: string }>('SELECT api_gate(NULL) v'))[0].v, 'ok');
  assert.equal((await rows<{ v: boolean }>("SELECT consume_request_limit('made-up-bucket') v"))[0].v, false);
  await asPostgres();
  assert.equal((await rows("SELECT 1 FROM request_limits WHERE bucket = 'made-up-bucket'")).length, 0);
  await asScenario('E', 'aal1');
  assert.equal((await rows<{ v: string }>("SELECT api_gate('catalog') v"))[0].v, 'unassured');
  const register = (installation: string) => attempt("SELECT register_native_push_installation($1, 'ExpoPushToken[policyregression01]', 'policy-project', 'ios')", [installation]);
  assert.equal((await register('policy-installation-e'))?.code, '42501', 'aal1 token cannot link a device');
  assert.equal((await attempt("SELECT unlink_native_push_installation('policy-installation-e', 'ExpoPushToken[policyregression01]')"))?.code, '42501');
  await asScenario('E', 'aal2');
  assert.equal(await register('policy-installation-e'), null);
  await asUser({ sub: U.A, session: REVOKED_SESSION, aal: 'aal1' });
  assert.equal((await rows<{ v: string }>("SELECT api_gate('catalog') v"))[0].v, 'unassured');
  await asUser(null);
  for (const fn of ["api_gate('catalog')", 'session_assured()', "consume_request_limit('catalog')", 'my_club_ids()', `club_role('${CLUB.A}')`]) {
    assert.equal((await attempt(`SELECT ${fn}`))?.code, '42501', `anon cannot execute ${fn}`);
  }
});
