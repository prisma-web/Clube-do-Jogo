// Shared fixture for the phase 2 SQL tests (supabase/migrations/20261127*).
//
// Every test file opens one transaction on the local stack and always rolls it back; each step
// runs inside a savepoint, so steps do not see each other's writes.
//
// PHASE2_REAPPLY=1 re-applies the 20261127* migrations inside that transaction first. They are
// idempotent, so this is how an edited migration is tested before `npm run db:local` records it
// (local database only; refused for any other host).
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';

export const DB_URL = process.env.LOCAL_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54382/postgres';

export type World = ReturnType<typeof world>;

/** Ids for one test file; `block` keeps files from colliding with each other and with other suites. */
export function world(block: number) {
  const id = (n: number) => `00000000-0000-4000-${block}-${String(n).padStart(12, '0')}`;
  // A owner, B admin, C and D members, E banned, F stranger (no club), G left the club,
  // H member of the other club only.
  const U = { A: id(1), B: id(2), C: id(3), D: id(4), E: id(5), F: id(6), G: id(7), H: id(8) };
  const SESSION = Object.fromEntries(Object.keys(U).map((k, i) => [k, id(301 + i)])) as Record<keyof typeof U, string>;
  return { id, U, SESSION, CLUB: id(101), OTHER_CLUB: id(102), GAMES: [id(201), id(202), id(203), id(204)], CYCLE: id(401), OLD_CYCLE: id(402), OTHER_CYCLE: id(403) };
}
export type UserKey = keyof World['U'];

export function connect() {
  return new pg.Client({ connectionString: DB_URL });
}

export function helpers(db: pg.Client, w: World) {
  async function as(key: UserKey | null) {
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
      key ? JSON.stringify({ sub: w.U[key], role: 'authenticated', session_id: w.SESSION[key], aal: 'aal1', email: `${key.toLowerCase()}@phase2.test` }) : '',
    ]);
    await db.query(key ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon');
  }
  async function asService() {
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claims', '', true)");
    await db.query('SET LOCAL ROLE service_role');
  }
  /** Superuser, no session: for fixtures and for reading what RLS would hide. */
  async function asRoot() {
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claims', '', true)");
  }
  async function attempt<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params: unknown[] = []) {
    await db.query('SAVEPOINT attempt');
    try {
      const result = await db.query<T>(sql, params);
      await db.query('RELEASE SAVEPOINT attempt');
      return { error: null as pg.DatabaseError | null, rows: result.rows };
    } catch (error) {
      await db.query('ROLLBACK TO SAVEPOINT attempt');
      return { error: error as pg.DatabaseError, rows: [] as T[] };
    }
  }
  /** Calls an RPC and returns its single value; throws on error. */
  async function call<T = unknown>(sql: string, params: unknown[] = []): Promise<T> {
    const result = await db.query(`SELECT ${sql} AS value`, params);
    return result.rows[0].value as T;
  }
  /** The stable error key (message) of a failing call, or null when it succeeds. */
  async function failure(sql: string, params: unknown[] = []) {
    const { error } = await attempt(`SELECT ${sql}`, params);
    return error ? error.message : null;
  }
  async function rows<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params: unknown[] = []) {
    return (await db.query<T>(sql, params)).rows;
  }
  /** Request limits count per transaction-time minute; clear them when a step makes many calls. */
  async function resetLimits() {
    const role = (await db.query('SELECT current_user AS u')).rows[0].u as string;
    const claims = (await db.query("SELECT current_setting('request.jwt.claims', true) AS c")).rows[0].c as string | null;
    await db.query('RESET ROLE');
    await db.query('DELETE FROM request_limits');
    if (role !== 'postgres') {
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [claims || '']);
      await db.query(`SET LOCAL ROLE ${role}`);
    }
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
  async function notifications(key: UserKey, kind?: string) {
    const role = (await db.query('SELECT current_user AS u')).rows[0].u as string;
    const claims = (await db.query("SELECT current_setting('request.jwt.claims', true) AS c")).rows[0].c as string | null;
    await db.query('RESET ROLE');
    const result = await db.query(
      `SELECT n.id, n.kind, n.actor_id, n.payload, n.href, n.read_at, n.club_id,
              (SELECT o.state FROM notification_outbox o WHERE o.notification_id = n.id) AS push
       FROM user_notifications n WHERE n.user_id = $1 AND ($2::text IS NULL OR n.kind = $2) ORDER BY n.created_at, n.id`,
      [w.U[key], kind ?? null],
    );
    if (role !== 'postgres') {
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [claims || '']);
      await db.query(`SET LOCAL ROLE ${role}`);
    }
    return result.rows as Array<{ id: string; kind: string; actor_id: string | null; payload: Record<string, unknown>; href: string; read_at: Date | null; club_id: string | null; push: string | null }>;
  }
  return { as, asService, asRoot, attempt, call, failure, rows, resetLimits, step, notifications };
}

/** Begins the transaction and inserts people, two clubs, games and cycles. */
export async function setup(db: pg.Client, w: World) {
  await db.connect();
  await db.query('BEGIN');
  if (process.env.PHASE2_REAPPLY === '1') {
    if (!['127.0.0.1', 'localhost'].includes(new URL(DB_URL).hostname)) throw new Error('PHASE2_REAPPLY is for the local database only.');
    const dir = new URL('../../supabase/migrations/', import.meta.url);
    for (const name of readdirSync(dir).filter(n => n.startsWith('20261127') && n.endsWith('.sql')).sort())
      await db.query(readFileSync(new URL(name, dir), 'utf8').replace(/^\s*(BEGIN|COMMIT);/gm, ''));
  }
  await db.query('SET LOCAL session_replication_role = replica');
  for (const [key, uid] of Object.entries(w.U)) {
    await db.query("INSERT INTO auth.users(id, email, aud, role) VALUES ($1, $2, 'authenticated', 'authenticated')", [uid, `${key.toLowerCase()}@phase2.test`]);
    await db.query("INSERT INTO public.profiles(id, name, updated_at) VALUES ($1, $2, '2000-01-01')", [uid, `Pessoa ${key}`]);
    await db.query('INSERT INTO auth.sessions(id, user_id) VALUES ($1, $2)', [w.SESSION[key as UserKey], uid]);
    await db.query("INSERT INTO public.account_preferences(user_id, library_visibility) VALUES ($1, 'private')", [uid]);
  }
  await db.query("INSERT INTO public.clubs(id, name, slug) VALUES ($1, 'Clube Fase 2', $3), ($2, 'Outro Clube', $4)",
    [w.CLUB, w.OTHER_CLUB, `fase2-${w.CLUB.slice(19, 23)}`, `outro-${w.CLUB.slice(19, 23)}`]);
  await db.query('INSERT INTO public.club_settings(club_id) VALUES ($1), ($2)', [w.CLUB, w.OTHER_CLUB]);
  await db.query(`INSERT INTO public.club_memberships(club_id, user_id, role, status) VALUES
    ($1, $2, 'owner', 'active'), ($1, $3, 'admin', 'active'), ($1, $4, 'member', 'active'), ($1, $5, 'member', 'active'),
    ($1, $6, 'member', 'banned'), ($1, $7, 'member', 'left'), ($8, $9, 'owner', 'active')`,
  [w.CLUB, w.U.A, w.U.B, w.U.C, w.U.D, w.U.E, w.U.G, w.OTHER_CLUB, w.U.H]);
  for (const [n, game] of w.GAMES.entries()) await db.query('INSERT INTO public.games(id, title) VALUES ($1, $2)', [game, `Jogo fase 2 ${n}`]);
  await db.query(`INSERT INTO public.club_cycles(id, club_id, month, game_id, status, started_at, ends_at) VALUES
    ($1, $4, '2026-11', $6, 'active', now() - interval '10 days', now() + interval '20 days'),
    ($2, $4, '2026-10', $7, 'closed', now() - interval '40 days', now() - interval '10 days'),
    ($3, $5, '2026-11', $6, 'active', now() - interval '10 days', now() + interval '20 days')`,
  [w.CYCLE, w.OLD_CYCLE, w.OTHER_CYCLE, w.CLUB, w.OTHER_CLUB, w.GAMES[0], w.GAMES[1]]);
  await db.query('SET LOCAL session_replication_role = origin');
}

export async function teardown(db: pg.Client) {
  await db.query('ROLLBACK').catch(() => undefined);
  await db.end();
}
