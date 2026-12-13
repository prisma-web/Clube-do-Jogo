import { exportJWK, generateKeyPair } from 'jose';
import pg from 'pg';
import { issueAccessToken, signingKeys, verifyAccessToken } from '../../apps/cf-api/src/auth/tokens';
import type { Env } from '../../apps/cf-api/src/env';

export const URLS = {
  source: required('NEON_PARITY_SOURCE_URL'),
  app: required('NEON_PARITY_APP_URL'),
  copy: required('NEON_PARITY_COPY_URL'),
  plain: required('NEON_PARITY_PLAIN_URL'),
  work: required('NEON_PARITY_WORK'),
};

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set: run tests/parity/run-neon-parity.sh`);
  return value;
}

export type Issuer = { env: Env; publicJwk: string };

export async function issuer(): Promise<Issuer> {
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(privateKey)), kid: 'parity-key', alg: 'ES256' };
  const env = {
    JWT_SIGNING_KEY: JSON.stringify(jwk),
    JWT_ISSUER: 'https://clubedojogo-api.parity.test',
    JWT_AUDIENCE: 'clube-app',
  } as unknown as Env;
  const { jwks } = await signingKeys(env);
  return { env, publicJwk: JSON.stringify(jwks.keys[0]) };
}

export type Person = { id: string; email: string; sessionId: string };

export function session(db: pg.Client, keys: Issuer) {
  async function token(person: Person, nowSeconds = Math.floor(Date.now() / 1000)) {
    return issueAccessToken(keys.env, { userId: person.id, email: person.email, sessionId: person.sessionId }, nowSeconds);
  }

  async function begin() {
    await db.query('BEGIN');
    await db.query('SELECT set_config($1, $2, true)', ['pg_session_jwt.jwk', keys.publicJwk]);
  }

  async function reset() {
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('pg_session_jwt.session', '', true), set_config('request.jwt.claims', '', true)");
  }

  async function asUser(person: Person) {
    await asJwt(await token(person));
  }

  async function asJwt(jwt: string) {
    const verified = await verifyAccessToken(keys.env, jwt, Date.now());
    if (!verified) throw new Error('cf-api rejected its own token');
    await reset();
    await db.query('SELECT auth.init()');
    await db.query('SELECT auth.jwt_session_init($1)', [jwt]);
    await db.query('SET LOCAL ROLE authenticated');
  }

  async function asAnon() {
    await reset();
    await db.query('SET LOCAL ROLE anon');
  }

  async function asService() {
    await reset();
    await db.query('SET LOCAL ROLE service_role');
  }

  async function asOwner() {
    await reset();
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

  async function call<T = unknown>(sql: string, params: unknown[] = []): Promise<T> {
    return (await db.query(`SELECT ${sql} AS value`, params)).rows[0].value as T;
  }

  async function failure(sql: string, params: unknown[] = []) {
    const { error } = await attempt(`SELECT ${sql}`, params);
    return error ? error.message : null;
  }

  async function rows<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params: unknown[] = []) {
    return (await db.query<T>(sql, params)).rows;
  }

  async function asRootDo<T>(body: () => Promise<T>): Promise<T> {
    const role = (await db.query("SELECT current_setting('role') AS r")).rows[0].r as string;
    const claims = (await db.query("SELECT current_setting('pg_session_jwt.session', true) AS c")).rows[0].c as string | null;
    await db.query('RESET ROLE');
    try {
      return await body();
    } finally {
      if (role !== 'none') {
        await db.query("SELECT set_config('pg_session_jwt.session', $1, true)", [claims ?? '']);
        await db.query(`SET LOCAL ROLE ${role}`);
      }
    }
  }

  async function resetLimits() {
    await asRootDo(async () => {
      await db.query('DELETE FROM request_limits');
    });
  }

  return { token, begin, reset, asUser, asJwt, asAnon, asService, asOwner, attempt, call, failure, rows, asRootDo, resetLimits };
}
