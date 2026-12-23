import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { decodeJwt } from 'jose';
import pg from 'pg';
import { verifyAccessToken } from '../../apps/cf-api/src/auth/tokens';
import { issuer, session, URLS, type Person } from './neon-session';

const id = (n: number) => `00000000-0000-4000-a0a0-${String(n).padStart(12, '0')}`;
const person = (n: number, email: string): Person => ({ id: id(n), email, sessionId: randomUUID() });
const U = {
  A: person(1, 'ana@gmail.com'),
  B: person(2, 'bia@gmail.com'),
  C: person(3, 'caio@gmail.com'),
  D: person(4, 'duda@gmail.com'),
  E: person(5, 'eva@gmail.com'),
  F: person(6, 'fabi@gmail.com'),
};
const GAMES = [id(201), id(202), id(203), id(204)];
const CYCLE = id(401);
const MONTH = '2026-12';

const db = new pg.Client({ connectionString: URLS.app });
const keys = await issuer();
const s = session(db, keys);
const { asUser, asAnon, asService, asOwner, attempt, call, failure, rows, resetLimits } = s;
let club = '';

before(async () => {
  await db.connect();
  await s.begin();
});

after(async () => {
  await db.query('ROLLBACK').catch(() => undefined);
  await db.end();
});

test('the Supabase auth tables are gone and every user foreign key points at public.profiles', async () => {
  await asOwner();
  const [state] = await rows(`SELECT to_regclass('auth_compat.users') AS users, to_regclass('auth_compat.sessions') AS sessions,
    to_regclass('auth_compat.mfa_factors') AS factors,
    (SELECT count(*)::int FROM pg_constraint WHERE contype = 'f' AND confrelid = 'public.profiles'::regclass) AS anchored`);
  assert.deepEqual([state.users, state.sessions, state.factors], [null, null, null]);
  assert.ok(state.anchored >= 63, `${state.anchored} foreign keys reference profiles`);
  const [extension] = await rows(`SELECT array_agg(p.proname::text ORDER BY p.proname) AS owned FROM pg_proc p
    JOIN pg_depend d ON d.objid = p.oid AND d.deptype = 'e' WHERE p.pronamespace = 'auth'::regnamespace`);
  assert.deepEqual(extension.owned, ['decode_segment', 'init', 'jwt', 'jwt_session_init', 'session', 'uid', 'user_id'],
    'auth.uid() and auth.jwt() stay the extension functions');
});

test('install.sh prepares the hosted shape as neondb_owner and leaves the managed auth schema to the extension', async () => {
  await asOwner();
  const [hosted] = await rows(`SELECT pg_get_userbyid(n.nspowner) AS auth_owner,
    has_schema_privilege('neondb_owner', 'auth', 'CREATE') AS creates_in_auth,
    (SELECT bool_or(has_schema_privilege(r, 'auth', 'USAGE')) FROM unnest(ARRAY['anon', 'anonymous', 'authenticated', 'service_role']) r) AS api_sees_auth,
    (SELECT rolsuper FROM pg_roles WHERE rolname = 'neondb_owner') AS owner_super,
    to_regrole('postgres') IS NULL AS no_postgres,
    pg_get_userbyid((SELECT datdba FROM pg_database WHERE datname = current_database())) AS db_owner,
    pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid = 'public.profiles'::regclass)) AS profiles_owner
    FROM pg_namespace n WHERE n.nspname = 'auth'`);
  assert.deepEqual(hosted, { auth_owner: 'cloud_admin', creates_in_auth: false, api_sees_auth: false, owner_super: false, no_postgres: true,
    db_owner: 'neondb_owner', profiles_owner: 'neondb_owner' });
  const [installed] = await rows(`SELECT
    (SELECT count(*)::int FROM pg_class WHERE relnamespace = 'auth'::regnamespace) AS auth_relations,
    (SELECT count(*)::int FROM pg_proc p WHERE p.pronamespace = 'auth'::regnamespace
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')) AS auth_own_functions,
    to_regprocedure('auth_compat.role()') IS NOT NULL AS compat_role,
    EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.roleid = 'catalog_publisher'::regrole
       AND m.member = 'neondb_owner'::regrole AND m.set_option AND NOT m.inherit_option) AS publisher,
    EXISTS (SELECT 1 FROM pg_default_acl a WHERE a.defaclrole = 'neondb_owner'::regrole
       AND a.defaclnamespace = 'public'::regnamespace AND a.defaclobjtype = 'f') AS function_defaults`);
  assert.deepEqual(installed, { auth_relations: 0, auth_own_functions: 0, compat_role: true, publisher: true, function_defaults: true });
});

test('003 refuses a function body that names schema auth, which the API roles cannot see', async () => {
  await asOwner();
  const file = readFileSync('infra/neon-app/003_neon_profile_lifecycle.sql', 'utf8');
  await db.query('SAVEPOINT guard');
  const error = await db.query(`CREATE FUNCTION public.parity_reads_auth() RETURNS jsonb LANGUAGE sql STABLE AS 'SELECT auth.jwt()';\n${file}`)
    .then(() => null, (failure: Error) => failure);
  await db.query('ROLLBACK TO SAVEPOINT guard');
  assert.match(error?.message ?? '', /call auth_compat instead in parity_reads_auth\(\)/);
  await asAnon();
  assert.equal(await call('auth_compat.uid()'), null);
});

test('auth helpers read the verified pg_session_jwt session, never a forged request.jwt.claims', async () => {
  await asUser(U.A);
  const [me] = await rows(`SELECT auth_compat.uid() AS uid, auth_compat.role() AS role, auth_compat.jwt()->>'email' AS email,
    auth_compat.jwt()->>'sid' AS sid, session_assured() AS assured, list_own_sessions() AS sessions`);
  assert.deepEqual([me.uid, me.role, me.email, me.sid, me.assured], [U.A.id, 'authenticated', U.A.email, U.A.sessionId, true]);
  assert.equal(me.sessions.length, 1);
  assert.deepEqual([me.sessions[0].id, me.sessions[0].current, typeof me.sessions[0].created_at], [U.A.sessionId, true, 'string']);

  await asAnon();
  await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U.A.id, role: 'service_role', sid: 'x' })]);
  const [forged] = await rows('SELECT auth_compat.uid() AS uid, auth_compat.role() AS role');
  assert.deepEqual([forged.uid, forged.role], [null, 'anon']);
  assert.match((await failure('list_own_sessions()')) || '', /permission denied/);
  await db.query('RESET ROLE');
  await db.query('SET LOCAL ROLE authenticated');
  assert.deepEqual(await call('ARRAY[auth_compat.uid()::text, auth_compat.role(), session_assured()::text]'), [null, 'anon', 'false']);
  assert.match((await failure('list_own_sessions()')) || '', /Authentication required/);

  await asService();
  assert.equal(await call('auth_compat.role()'), 'service_role');

  await asOwner();
  await db.query("SELECT set_config('pg_session_jwt.session', $1, true)", [JSON.stringify({ sub: 'not-a-uuid', role: 'authenticated', sid: 's' })]);
  await db.query('SET LOCAL ROLE authenticated');
  const [bad] = await rows('SELECT auth_compat.uid() AS uid, auth_compat.role() AS role, session_assured() AS assured');
  assert.deepEqual([bad.uid, bad.role, bad.assured], [null, 'anon', false]);

  await asOwner();
  await db.query("SELECT set_config('pg_session_jwt.session', $1, true)", [JSON.stringify({ sub: U.A.id, role: 'service_role' })]);
  await db.query('SET LOCAL ROLE authenticated');
  const [spoof] = await rows('SELECT auth_compat.role() AS role, session_assured() AS assured');
  assert.deepEqual([spoof.role, spoof.assured], ['authenticated', false], 'a service_role claim does not lift an authenticated caller, and a token without sid is not a session');
});

test('the fallback build of 001 reads request.jwt.claims when pg_session_jwt is absent', async () => {
  const plain = new pg.Client({ connectionString: URLS.plain });
  await plain.connect();
  try {
    await plain.query('BEGIN');
    const probe = async (claims: unknown) => {
      await plain.query("SELECT set_config('request.jwt.claims', $1, true)", [claims === null ? '' : JSON.stringify(claims)]);
      return (await plain.query('SELECT auth_compat.uid() AS uid, auth_compat.role() AS role, auth_compat.jwt() AS jwt')).rows[0];
    };
    await plain.query('SET LOCAL ROLE authenticated');
    assert.deepEqual(await probe({ sub: U.B.id, sid: 's' }), { uid: U.B.id, role: 'authenticated', jwt: { sub: U.B.id, sid: 's' } });
    await plain.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [U.C.id]);
    assert.deepEqual(await probe({ sub: U.B.id }), { uid: U.C.id, role: 'authenticated', jwt: { sub: U.B.id } });
    await plain.query("SELECT set_config('request.jwt.claim.sub', '', true)");
    assert.deepEqual(await probe({ sub: '' }), { uid: null, role: 'anon', jwt: { sub: '' } });
    assert.deepEqual(await probe(null), { uid: null, role: 'anon', jwt: {} });
    await plain.query("SELECT set_config('request.jwt.claims', 'not json', true)");
    assert.deepEqual((await plain.query('SELECT auth_compat.uid() AS uid, auth_compat.jwt() AS jwt')).rows[0], { uid: null, jwt: {} });
    await plain.query('RESET ROLE');
    await plain.query('SET LOCAL ROLE service_role');
    assert.equal((await probe(null)).role, 'service_role');
    await plain.query('RESET ROLE');
    const [owned] = (await plain.query(`SELECT count(*)::int AS n FROM pg_depend d
      WHERE d.deptype = 'e' AND d.objid IN (to_regprocedure('auth.uid()'), to_regprocedure('auth.jwt()'))`)).rows;
    assert.equal(owned.n, 0);
  } finally {
    await plain.query('ROLLBACK');
    await plain.end();
  }
});

test('001 runs as a non-superuser database owner when the API roles were created without ADMIN OPTION for it', async () => {
  const admin = new pg.Client({ connectionString: URLS.source });
  await admin.connect();
  const database = `neon_owned_${Date.now()}`;
  try {
    await admin.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neondb_owner') THEN CREATE ROLE neondb_owner LOGIN CREATEROLE; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN CREATE ROLE authenticator LOGIN NOINHERIT; END IF;
    END $$`);
    await admin.query(`CREATE DATABASE ${database} OWNER neondb_owner`);
    const url = new URL(URLS.source);
    url.pathname = `/${database}`;
    url.username = 'neondb_owner';
    const owner = new pg.Client({ connectionString: url.toString() });
    const warnings: string[] = [];
    owner.on('notice', (notice) => warnings.push(notice.message ?? ''));
    await owner.connect();
    try {
      const file = readFileSync('infra/neon-app/001_neon_auth_compat.sql', 'utf8');
      const held = await owner.query(`SELECT rolsuper, pg_has_role('authenticated', 'USAGE') AS usage FROM pg_roles WHERE rolname = current_user`);
      assert.deepEqual(held.rows[0], { rolsuper: false, usage: false }, 'the owner neither is a superuser nor holds authenticated');
      await owner.query(file);
      await owner.query(file);
      assert.ok(warnings.some((w) => w.includes('authenticated') && w.includes('authenticator')), warnings.join('\n'));
      const [state] = (await owner.query(`SELECT to_regprocedure('auth.uid()') IS NOT NULL AS uid, to_regprocedure('auth_compat.role()') IS NOT NULL AS role,
        has_schema_privilege('authenticated', 'auth_compat', 'USAGE') AS usage`)).rows;
      assert.deepEqual(state, { uid: true, role: true, usage: true });
    } finally {
      await owner.end();
    }
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await admin.end();
  }
});

test('with pg_session_jwt installed but no JWK, a forged request.jwt.claims never becomes a session', async () => {
  const bare = new pg.Client({ connectionString: URLS.app });
  await bare.connect();
  try {
    await bare.query('BEGIN');
    await bare.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U.A.id, sid: 's', role: 'authenticated' })]);
    await bare.query('SET LOCAL ROLE authenticated');
    const [state] = (await bare.query('SELECT auth_compat.role() AS role, session_assured() AS assured, (SELECT count(*)::int FROM profiles) AS seen')).rows;
    assert.deepEqual(state, { role: 'anon', assured: false, seen: 0 });
  } finally {
    await bare.query('ROLLBACK');
    await bare.end();
  }
});

test('without a JWK, the Data API gateway session (authenticator, SET ROLE authenticated, verified claims) is the only one trusted', async () => {
  const url = new URL(URLS.app);
  url.username = 'authenticator';
  const gateway = new pg.Client({ connectionString: url.toString() });
  const me = person(91, 'gil@gmail.com');
  const jwt = await s.token(me);
  assert.ok(await verifyAccessToken(keys.env, jwt, Date.now()), 'cf-api rejected its own token');
  const verified = decodeJwt(jwt);
  const query = async (sql: string, params: unknown[] = []) => (await gateway.query(sql, params)).rows[0];
  const request = async (role: 'authenticated' | 'anon', claims: object | null) => {
    await gateway.query('RESET ROLE');
    await gateway.query("SELECT set_config('request.jwt.claims', $1, true)", [claims === null ? '' : JSON.stringify(claims)]);
    await gateway.query(`SET LOCAL ROLE ${role}`);
    return query(`SELECT session_user::text AS login, current_setting('role') AS guc, auth_compat.role() AS role, auth_compat.uid()::text AS uid`);
  };
  const assured = async () => (await query('SELECT session_assured() AS a')).a;
  const ownProfile = async () => (await query('SELECT count(*)::int AS n FROM profiles WHERE id = $1', [me.id])).n;
  await gateway.connect();
  try {
    await gateway.query('BEGIN');
    assert.equal((await query("SELECT coalesce(current_setting('pg_session_jwt.jwk', true), '') AS jwk")).jwk, '');
    await gateway.query('SET LOCAL ROLE service_role');
    assert.deepEqual((await query('SELECT ensure_profile($1, $2) AS value', [me.id, 'Gil'])).value, { id: me.id, created: true });

    const live = await request('authenticated', verified);
    assert.deepEqual(live, { login: 'authenticator', guc: 'authenticated', role: 'authenticated', uid: me.id });
    assert.equal(await assured(), true);
    assert.equal(await ownProfile(), 1, 'the gateway session reads its own profile');
    const { sessions } = await query('SELECT list_own_sessions() AS sessions');
    assert.deepEqual(sessions.map((x: { id: string }) => x.id), [me.sessionId], 'SECURITY DEFINER still sees the authenticated role GUC');
    assert.equal((await gateway.query("UPDATE profiles SET name = 'Gil Neon' WHERE id = $1", [me.id])).rowCount, 1);

    const next = decodeJwt(await s.token(person(93, 'hana@gmail.com')));
    assert.equal((await request('authenticated', next)).uid, next.sub, 'the next request on the same connection reads the next person');
    assert.equal((await request('authenticated', verified)).uid, me.id);
    await gateway.query('RESET ROLE');
    await gateway.query('SAVEPOINT bare');
    await assert.rejects(query('SELECT session_assured()'), /permission denied/, 'the gateway login without SET ROLE is no session');
    await gateway.query('ROLLBACK TO SAVEPOINT bare');

    for (const [role, claims, why] of [
      ['anon', verified, 'the anon role GUC'],
      ['authenticated', { ...verified, role: 'service_role' }, 'a service_role claim'],
      ['authenticated', { ...verified, role: 'anon' }, 'an anon role claim'],
      ['authenticated', { ...verified, role: undefined }, 'no role claim'],
      ['authenticated', null, 'no claims'],
    ] as const) {
      assert.equal((await request(role, claims)).role, 'anon', why);
      if (role === 'authenticated') assert.deepEqual([await assured(), await ownProfile()], [false, 0], why);
    }
    const sidless = await request('authenticated', { ...verified, sid: undefined, session_id: undefined });
    assert.deepEqual([sidless.role, await assured(), await ownProfile()], ['authenticated', false, 0], 'a token without sid is not a session');

    await gateway.query('RESET ROLE');
    await gateway.query('SET LOCAL ROLE service_role');
    await query('SELECT delete_user_account_data($1)', [me.id]);
    const deleted = await request('authenticated', verified);
    assert.deepEqual([deleted.role, await assured(), await ownProfile()], ['authenticated', false, 0], 'a deleted account is no session');
  } finally {
    await gateway.query('ROLLBACK');
    await gateway.end();
  }
});

test('without a JWK, no auth path loads pg_session_jwt, whose first load inside SECURITY DEFINER SET search_path empties request.jwt.claims', async () => {
  const admin = new pg.Client({ connectionString: URLS.app });
  const me = person(92, 'ivo@gmail.com');
  const claims = JSON.stringify(decodeJwt(await s.token(me)));
  const query = async (sql: string, params: unknown[] = []) => (await admin.query(sql, params)).rows[0];
  const login = async (user: 'authenticator' | 'cloud_admin') => {
    await admin.query('RESET ROLE');
    await admin.query(`SET LOCAL SESSION AUTHORIZATION ${user}`);
    await admin.query("SELECT set_config('request.jwt.claims', $1, true)", [claims]);
    await admin.query('SET LOCAL ROLE authenticated');
    return query(`SELECT session_assured() AS assured, (SELECT count(*)::int FROM profiles WHERE id = $1) AS profile,
      auth_compat.role() AS role, auth_compat.uid()::text AS uid, auth_compat.jwt()->>'sid' AS sid,
      current_setting('request.jwt.claims') = $2 AS kept`, [me.id, claims]);
  };
  await admin.connect();
  try {
    await admin.query('BEGIN');
    await admin.query('SET LOCAL ROLE service_role');
    await query('SELECT ensure_profile($1, $2)', [me.id, 'Ivo']);
    await admin.query('RESET ROLE');
    await admin.query(`UPDATE pg_proc SET prolang = (SELECT oid FROM pg_language WHERE lanname = 'c'), probin = 'pg_session_jwt_unloadable',
      prosrc = 'session' WHERE oid = 'auth.session()'::regprocedure`);

    assert.deepEqual(await login('authenticator'), { assured: true, profile: 1, role: 'authenticated', uid: me.id, sid: me.sessionId, kept: true });
    assert.deepEqual((await query('SELECT list_own_sessions() AS s')).s.map((x: { id: string }) => x.id), [me.sessionId]);
    assert.deepEqual(await login('cloud_admin'), { assured: false, profile: 0, role: 'anon', uid: null, sid: null, kept: true },
      'a direct login with the same claims stays anonymous');

    await admin.query('RESET ROLE');
    await admin.query('RESET SESSION AUTHORIZATION');
    await admin.query("SELECT set_config('pg_session_jwt.jwk', $1, true)", [keys.publicJwk]);
    await admin.query('SET LOCAL ROLE authenticated');
    await assert.rejects(query('SELECT auth_compat.uid()'), /pg_session_jwt_unloadable/, 'with a JWK the session still comes from the extension');
  } finally {
    await admin.query('ROLLBACK');
    await admin.end();
  }
});

test('ensure_profile creates the profile once, for the service role or the signed-in person only', async () => {
  await asService();
  for (const key of ['A', 'B', 'C', 'D', 'F'] as const) {
    assert.deepEqual(await call('ensure_profile($1, $2, $3)', [U[key].id, `Pessoa ${key}`, 'https://cdn.test/a.png']), { id: U[key].id, created: true });
  }
  assert.deepEqual(await call('ensure_profile($1, $2)', [U.A.id, 'Outro nome']), { id: U.A.id, created: false });

  await asAnon();
  assert.match((await failure('ensure_profile($1)', [U.E.id])) || '', /permission denied/);
  await asUser(U.E);
  assert.match((await failure('ensure_profile($1, $2)', [U.A.id, 'Roubo'])) || '', /Authentication required/);
  assert.deepEqual(await call('ensure_profile($1, $2, $3)', [U.E.id, '  ', 'javascript:alert(1)']), { id: U.E.id, created: true });
  assert.deepEqual(await call('ensure_profile($1, $2)', [U.E.id, 'De novo']), { id: U.E.id, created: false });

  await asOwner();
  const people = await rows('SELECT p.id, p.name, p.email, p.avatar_url, r.role FROM profiles p LEFT JOIN user_roles r ON r.user_id = p.id WHERE p.id = ANY ($1) ORDER BY p.id', [Object.values(U).map((u) => u.id)]);
  assert.deepEqual(people.map((p) => [p.name, p.email, p.avatar_url, p.role]), [
    ['Pessoa A', null, 'https://cdn.test/a.png', 'member'],
    ['Pessoa B', null, 'https://cdn.test/a.png', 'member'],
    ['Pessoa C', null, 'https://cdn.test/a.png', 'member'],
    ['Pessoa D', null, 'https://cdn.test/a.png', 'member'],
    ['Membro', U.E.email, null, 'member'],
    ['Pessoa F', null, 'https://cdn.test/a.png', 'member'],
  ]);
  await db.query("UPDATE profiles SET created_at = now() - interval '60 days'");
  await db.query("INSERT INTO user_roles(user_id, role) VALUES ($1, 'admin') ON CONFLICT (user_id) DO UPDATE SET role = 'admin'", [U.F.id]);
  for (const [n, game] of GAMES.entries()) await db.query('INSERT INTO games(id, title) VALUES ($1, $2)', [game, `Jogo Neon ${n}`]);
});

test('a club is created, invites are redeemed and members read their club through RLS', async () => {
  await asUser(U.A);
  await resetLimits();
  club = await call<string>('(create_club($1, $2)).id', ['Clube Neon', 'clube-neon']);
  const invite = await call<{ token: string; code: string | null }>('create_club_invite($1)', [club]);
  for (const key of ['B', 'C', 'D'] as const) {
    await asUser(U[key]);
    await resetLimits();
    assert.equal((await call<{ club_id: string }>('redeem_club_invite($1)', [invite.code ?? invite.token])).club_id, club);
  }
  await asUser(U.B);
  const members = await rows('SELECT user_id, role, status FROM club_memberships WHERE club_id = $1 ORDER BY user_id', [club]);
  assert.deepEqual(members.map((m) => [m.user_id, m.role, m.status]), [
    [U.A.id, 'owner', 'active'], [U.B.id, 'member', 'active'], [U.C.id, 'member', 'active'], [U.D.id, 'member', 'active'],
  ]);
  assert.equal((await rows('SELECT club_id FROM club_settings WHERE club_id = $1', [club])).length, 1);
  await asUser(U.E);
  assert.equal((await rows('SELECT 1 FROM club_memberships WHERE club_id = $1', [club])).length, 0, 'an outsider sees no memberships');
  await asAnon();
  assert.match((await attempt('SELECT 1 FROM clubs WHERE id = $1', [club])).error?.message ?? '', /permission denied/, 'anon reads no club');
});

async function vote(who: Person, game: string, choice: string | null) {
  await asUser(who);
  await resetLimits();
  return call<{ privacy: string; my_choice: string | null; counts: Record<string, number> | null }>('cast_vote($1, $2, $3, $4)', [club, MONTH, game, choice]);
}

test('open voting: cast_vote, club_ranking, my_pending_votes and club_vote_participation', async () => {
  await asOwner();
  await db.query(`INSERT INTO club_cycles(id, club_id, month, game_id, status, started_at, ends_at)
    VALUES ($1, $2, '2026-11', $3, 'active', now() - interval '10 days', now() + interval '20 days')`, [CYCLE, club, GAMES[0]]);
  const first = await vote(U.B, GAMES[1], 'would_play');
  assert.equal(first.privacy, 'open');
  await vote(U.C, GAMES[1], 'would_play');
  await vote(U.C, GAMES[2], 'would_not_play');
  await vote(U.D, GAMES[2], 'neutral');
  await asUser(U.A);
  const ranking = await call<{ items: Array<{ game: { id: string }; would_play_count: number; points: number }> }>('club_ranking($1, $2)', [club, MONTH]);
  assert.deepEqual(ranking.items.map((item) => [item.game.id, item.would_play_count]), [[GAMES[1], 2], [GAMES[2], 0]]);
  const pending = await call<Array<{ club_id: string; pending: number }>>('my_pending_votes()');
  assert.deepEqual(pending.map((p) => [p.club_id, p.pending]), [[club, 2]]);
  const participation = await call<Record<string, unknown>>('club_vote_participation($1)', [club]);
  assert.ok(participation && typeof participation === 'object');
  await vote(U.C, GAMES[2], null);
  await asUser(U.A);
  const after = await call<{ items: Array<{ game: { id: string }; neutral_count: number; would_not_play_count: number }> }>('club_ranking($1, $2)', [club, MONTH]);
  const third = after.items.find((item) => item.game.id === GAMES[2]);
  assert.deepEqual([third?.neutral_count, third?.would_not_play_count], [1, 0], 'withdrawing a vote updates the ranking');
  await asUser(U.E);
  assert.match((await failure('cast_vote($1, $2, $3, $4)', [club, MONTH, GAMES[1], 'would_play'])) || '', /row-level security|Membership|not allowed|permission/i);
});

test('vote limit and secret voting behave as on Supabase', async () => {
  await asUser(U.A);
  await db.query('UPDATE club_settings SET vote_limit = 2, vote_limit_custom = true WHERE club_id = $1', [club]);
  await vote(U.D, GAMES[0], 'would_play');
  await vote(U.D, GAMES[1], 'would_play');
  await asUser(U.D);
  assert.equal(await failure('cast_vote($1, $2, $3, $4)', [club, MONTH, GAMES[3], 'would_play']), 'vote_limit_reached');

  await asUser(U.A);
  await db.query('UPDATE club_settings SET secret_voting = true WHERE club_id = $1', [club]);
  const hidden = await vote(U.B, GAMES[2], 'would_play');
  assert.equal(hidden.privacy, 'hidden');
  assert.equal(hidden.counts, null);
  await asUser(U.C);
  const ranking = await call<{ privacy: string; items: Array<{ would_play: unknown[] }> }>('club_ranking($1, $2)', [club, MONTH]);
  assert.equal(ranking.privacy, 'hidden');
  const compact = await call<{ privacy: string; people: Array<{ id: string }>; items: Array<{ counts: number[] | null }> }>('club_ranking_compact($1, $2)', [club, MONTH]);
  assert.equal(compact.privacy, 'hidden');
  assert.deepEqual(compact.people.map(person => person.id), [U.C.id]);
  assert.ok(compact.items.length > 0 && compact.items.every(item => item.counts === null));
  await asUser(U.A);
  await db.query('UPDATE club_settings SET secret_voting = false WHERE club_id = $1', [club]);
});

test('meetings and their thread: create, update, RSVP, post and react', async () => {
  await asUser(U.A);
  await resetLimits();
  const starts = new Date(Date.now() + 5 * 86400_000).toISOString();
  const meeting = await call<{ id: string; title: string }>('create_club_meeting($1, $2, $3, NULL, $4, $5)', [club, 'Noite Neon', 'in_person', starts, 'Casa da Ana']);
  const updated = await call<{ title: string }>('update_club_meeting($1, $2)', [meeting.id, JSON.stringify({ title: 'Noite Neon 2' })]);
  assert.equal(updated.title, 'Noite Neon 2');
  await asUser(U.B);
  await resetLimits();
  await db.query("SELECT set_meeting_rsvp($1, 'going', 'Levo o bolo')", [meeting.id]);
  const message = await call<{ id: string; body: string }>('post_thread_message($1, $2, $3)', ['meeting', meeting.id, 'Bora jogar']);
  assert.equal(message.body, 'Bora jogar');
  await asUser(U.C);
  await resetLimits();
  assert.equal(await call('set_thread_reaction($1, $2, $3)', ['meeting', message.id, '🔥']), true);
  await asUser(U.E);
  assert.equal(await failure("set_meeting_rsvp($1, 'going')", [meeting.id]), 'Membership required');
  await asUser(U.A);
  const rsvps = await rows('SELECT user_id, status FROM club_meeting_rsvps WHERE meeting_id = $1', [meeting.id]);
  assert.deepEqual(rsvps.map((r) => [r.user_id, r.status]), [[U.B.id, 'going']]);
  const reactions = await rows('SELECT user_id FROM club_message_reactions WHERE message_id = $1', [message.id]);
  assert.deepEqual(reactions.map((r) => r.user_id), [U.C.id]);
});

test('diary: save_registro and game_statuses drive apply_log and log_from_status, including deletes', async () => {
  await asUser(U.C);
  await resetLimits();
  const saved = await call<{ status: string; logs: Array<{ id: string }> }>('save_registro($1, $2, $3)',
    [GAMES[3], JSON.stringify({ id: randomUUID(), status_after: 'playing', started_on: '2026-12-01', started_precision: 'day', visibility: 'public' }), null]);
  assert.equal(saved.status, 'playing');
  assert.equal((await rows('SELECT status FROM game_statuses WHERE user_id = auth_compat.uid() AND game_id = $1', [GAMES[3]]))[0].status, 'playing');
  const removed = await call<{ status: string | null }>('delete_registro($1, $2)', [GAMES[3], saved.logs[0].id]);
  assert.equal(removed.status, null);
  assert.equal((await rows('SELECT 1 FROM game_logs WHERE user_id = auth_compat.uid() AND game_id = $1', [GAMES[3]])).length, 0);

  await db.query("INSERT INTO game_statuses(user_id, game_id, status) VALUES (auth_compat.uid(), $1, 'playing')", [GAMES[2]]);
  const implied = await rows('SELECT status_after, implied FROM game_logs WHERE user_id = auth_compat.uid() AND game_id = $1', [GAMES[2]]);
  assert.deepEqual(implied.map((l) => [l.status_after, l.implied]), [['playing', true]], 'log_from_status writes the implied log');
  await db.query('DELETE FROM game_statuses WHERE user_id = auth_compat.uid() AND game_id = $1', [GAMES[2]]);
  assert.equal((await rows('SELECT 1 FROM game_logs WHERE user_id = auth_compat.uid() AND game_id = $1', [GAMES[2]])).length, 0, 'clearing the shelf removes the implied log');
});

test('explore_home and the trending pipeline read profiles instead of auth.users', async () => {
  for (const who of [U.B, U.C, U.D]) {
    await asUser(who);
    await resetLimits();
    await call('save_registro($1, $2, $3)', [GAMES[1], JSON.stringify({ id: randomUUID(), status_after: 'playing', started_on: '2026-12-01', started_precision: 'day', visibility: 'public' }), null]);
  }
  await asService();
  const signals = await call<Array<{ game_id: string; people: number }>>('trending_signals(30, 7, 3, 7)');
  assert.deepEqual(signals.map((x) => [x.game_id, x.people]), [[GAMES[1], 3]]);
  await asOwner();
  await db.query("UPDATE profiles SET created_at = now() WHERE id = $1", [U.D.id]);
  await asService();
  assert.deepEqual(await call('trending_signals(30, 7, 3, 7)'), [], 'a profile younger than min_account_days does not count');
  assert.equal(await call('save_trending_games($1::jsonb)', [JSON.stringify(signals.map(({ game_id, people }) => ({ game_id, people })))]), 1);
  await asUser(U.E);
  const trending = await call<Array<{ id?: string; game?: { id: string } }>>('trending_games()');
  assert.equal(trending.length, 1);
  const home = await call<Record<string, unknown>>('explore_home()');
  assert.ok(home && typeof home === 'object');
  await asAnon();
  assert.ok(await call('explore_home()'));
  await asOwner();
  await db.query("UPDATE profiles SET created_at = now() - interval '60 days' WHERE id = $1", [U.D.id]);
});

test('locked profiles and blocks', async () => {
  await asUser(U.D);
  await db.query('INSERT INTO account_preferences(user_id, profile_locked) VALUES (auth_compat.uid(), true) ON CONFLICT (user_id) DO UPDATE SET profile_locked = true');
  await asOwner();
  assert.equal(await call('private.is_profile_locked($1)', [U.D.id]), true);
  await asService();
  const locked = await call<Array<{ game_id: string; people: number }>>('trending_signals(30, 7, 2, 7)');
  assert.deepEqual(locked.map((x) => [x.game_id, x.people]), [[GAMES[1], 2]], 'a locked profile leaves the trending signal');
  await asUser(U.D);
  await db.query('UPDATE account_preferences SET profile_locked = false WHERE user_id = auth_compat.uid()');
  await asUser(U.E);
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES (auth_compat.uid(), $1)', [U.B.id]);
  assert.deepEqual((await rows('SELECT blocked_user_id FROM user_blocks WHERE user_id = auth_compat.uid()')).map((r) => r.blocked_user_id), [U.B.id]);
  await asUser(U.B);
  assert.equal((await rows('SELECT 1 FROM user_blocks WHERE user_id = $1', [U.E.id])).length, 0, 'the blocked person cannot read the block');
});

test('GOTY: is_goty_bolao_open and is_goty_personal_open keep their signature and set_goty_event_settings stays admin-only', async () => {
  await asOwner();
  const signatures = await rows(`SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args, pg_get_function_result(p.oid) AS result,
      p.provolatile, p.prosecdef, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('is_goty_bolao_open', 'is_goty_personal_open') ORDER BY 1`);
  assert.deepEqual(signatures.map((f) => [f.proname, f.args, f.result, f.provolatile, f.prosecdef]), [
    ['is_goty_bolao_open', 'check_edition_year integer', 'boolean', 's', true],
    ['is_goty_personal_open', 'check_edition_year integer', 'boolean', 's', true],
  ]);
  assert.deepEqual(signatures.map((f) => [f.anon, f.authenticated]), [[false, true], [false, true]], 'the Data API exposes them to signed-in people only, as Supabase does');
  await asUser(U.B);
  assert.equal(await call('is_goty_personal_open(2026)'), true);
  assert.match((await failure("set_goty_event_settings(2026, 'open')")) || '', /administradores/);
  await asUser(U.F);
  assert.equal(await call('goty_can_manage(2026)'), true);
  const closes = new Date(Date.now() + 86400_000).toISOString();
  assert.equal(await call<string>("(set_goty_event_settings(2026, 'open', $1)).status", [closes]), 'open');
  assert.equal(await call('is_goty_bolao_open(2026)'), true);
  await call("set_goty_event_settings(2026, 'locked')");
  assert.equal(await call('is_goty_bolao_open(2026)'), false);
  await asAnon();
  assert.match((await failure('is_goty_bolao_open(2026)')) || '', /permission denied/);
});

test('rewards: acknowledge_reward_grant marks only the caller’s grant', async () => {
  await asOwner();
  const [reward] = await rows('SELECT id FROM club_rewards ORDER BY id LIMIT 1');
  const [grant] = await rows('INSERT INTO user_reward_grants (user_id, reward_id) VALUES ($1, $2) RETURNING id', [U.B.id, reward.id]);
  await asUser(U.C);
  await attempt('SELECT acknowledge_reward_grant($1)', [grant.id]);
  await asUser(U.B);
  assert.equal((await rows('SELECT seen_at FROM user_reward_grants WHERE id = $1', [grant.id]))[0].seen_at, null);
  await call('acknowledge_reward_grant($1)', [grant.id]);
  assert.notEqual((await rows('SELECT seen_at FROM user_reward_grants WHERE id = $1', [grant.id]))[0].seen_at, null);
});

test('delete_user_account_data: service role only, owners must hand over, audit history anonymizes', async () => {
  await asUser(U.C);
  assert.match((await failure('delete_user_account_data($1)', [U.C.id])) || '', /permission denied/);
  await asService();
  assert.match((await failure('delete_user_account_data($1)', [U.A.id])) || '', /Transfer club ownership before deleting the account: clube-neon/);

  const deleted = await call<{ outcome: string }>('delete_user_account_data($1)', [U.C.id]);
  assert.equal(deleted.outcome, 'deleted');
  await asOwner();
  for (const table of ['profiles', 'club_memberships', 'votes', 'game_logs', 'game_statuses', 'club_message_reactions', 'user_roles']) {
    const column = table === 'profiles' ? 'id' : 'user_id';
    assert.equal((await rows(`SELECT 1 FROM ${table} WHERE ${column} = $1`, [U.C.id])).length, 0, table);
  }

  await db.query("INSERT INTO club_invites(club_id, invited_by, token_hash, expires_at) VALUES ($1, $2, $3, now() + interval '1 day')", [club, U.B.id, randomUUID()]);
  await db.query("INSERT INTO role_events(target_user_id, changed_by, previous_role, new_role) VALUES ($1, $2, 'member', 'admin')", [U.F.id, U.B.id]);
  await asService();
  const anonymized = await call<{ outcome: string; kept_for: string[] }>('delete_user_account_data($1)', [U.B.id]);
  assert.deepEqual([anonymized.outcome, anonymized.kept_for], ['anonymized', ['role_events.changed_by']]);
  await asOwner();
  const [ghost] = await rows('SELECT name, email, avatar_url, deleted_at FROM profiles WHERE id = $1', [U.B.id]);
  assert.deepEqual([ghost.name, ghost.email, ghost.avatar_url, ghost.deleted_at !== null], ['Conta excluída', null, null, true]);
  assert.equal((await rows('SELECT 1 FROM club_memberships WHERE user_id = $1', [U.B.id])).length, 0);
  assert.equal((await rows('SELECT 1 FROM game_logs WHERE user_id = $1', [U.B.id])).length, 0);
  assert.equal((await rows('SELECT 1 FROM role_events WHERE changed_by = $1', [U.B.id])).length, 1);
  assert.equal((await rows('SELECT 1 FROM club_invites WHERE invited_by = $1', [U.B.id])).length, 0, 'invites the person sent go with the account');
  await asService();
  assert.match((await failure('ensure_profile($1)', [U.B.id])) || '', /Account deleted/);
  assert.deepEqual(await call('delete_user_account_data($1)', [randomUUID()]).then((r: unknown) => (r as { outcome: string }).outcome), 'absent');
});
