import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test, type TestContext } from 'node:test';
import pg from 'pg';
import { describeServerError } from '../../packages/data/src/errors';

const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing: run npm run test:cutover`);
  return value;
};
const DB = env('CUTOVER_DB_URL');
const AUTH = env('CUTOVER_AUTH_URL');
const REST = env('CUTOVER_REST_URL');
const FROZEN = { code: 'clube_frozen', message: 'O Clube do Jogo está em manutenção. Seus dados estão guardados. Tente novamente em alguns minutos.' };
const MOVED = { code: 'clube_moved', message: 'O Clube do Jogo mudou de casa. Atualize o app, ou recarregue a página, para continuar.' };

const psqlArgs = (file: string, extra: string[] = [], url = DB) => ['-X', '-q', '-At', '-f', `infra/app-db/cutover/${file}`, ...extra, url];
function run(file: string, extra: string[] = [], url = DB) {
  const { status, stdout, stderr } = spawnSync('psql', psqlArgs(file, extra, url), { encoding: 'utf8' });
  return { status, stdout, stderr };
}
function apply(file: string, extra: string[] = []) {
  const result = run(file, extra);
  assert.equal(result.status, 0, `${file}: ${result.stderr}`);
  return result.stdout;
}
function freezeUntilItClosesSessions() {
  const dir = 'infra/app-db/cutover';
  const [beforeClosing, closing] = readFileSync(`${dir}/freeze.sql`, 'utf8').split('\nSELECT a.usename');
  assert.ok(closing && beforeClosing.includes('COMMENT ON SCHEMA cutover IS %L'), 'freeze.sql records its start time, then closes sessions');
  const { status, stderr } = spawnSync('psql', ['-X', '-q', '-f', '-', DB], { cwd: dir, input: `${beforeClosing}\n`, encoding: 'utf8' });
  assert.equal(status, 0, stderr);
}
const LISTENER = "usename = 'authenticator' AND query LIKE 'LISTEN%'";
const ALLOW_AFTER_MOVE = ['-v', 'allow_after_move=yes'];
const ALLOW_SUPERUSER = ['-v', 'allow_superuser_sessions=yes'];
const check = (extra: string[] = []) => apply('check.sql', extra).split('\n')[0].split('|');
const state = (extra: string[] = []) => check(extra)[0];
const olderThanFreeze = () => check()[6];
const writeCounters = () => apply('check.sql').split('\n').filter((line) => /^(auth|private|public)\|/.test(line));

const urlAs = (user: string) => Object.assign(new URL(DB), { username: user }).toString();
async function connected(config: pg.ClientConfig = {}) {
  const db = new pg.Client({ connectionString: DB, ...config });
  db.on('error', () => undefined);
  await db.connect();
  return db;
}
async function direct<T extends pg.QueryResultRow>(sql: string, values: unknown[] = [], config: pg.ClientConfig = {}) {
  const db = await connected(config);
  try {
    return (await db.query<T>(sql, values)).rows;
  } finally {
    await db.end();
  }
}
const overFreeze = (sql: string) => direct(sql, [], { options: '-c default_transaction_read_only=off' });
const gameCount = async () => (await direct<{ n: number }>('SELECT count(*)::int AS n FROM public.games'))[0].n;
const settings = () => direct(`SELECT setrole::regrole::text AS role, setdatabase <> 0 AS scoped, unnest(setconfig) AS setting
  FROM pg_db_role_setting ORDER BY 1, 2, 3`);
const publicAccess = () => direct("SELECT unnest(nspacl)::text AS entry FROM pg_namespace WHERE nspname = 'public' ORDER BY 1");

function serviceToken() {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  return `${body}.${createHmac('sha256', env('CUTOVER_JWT_SECRET')).update(body).digest('base64url')}`;
}
const SERVICE = serviceToken();

async function rest(method: string, path: string, token: string | null, body?: unknown, profile = 'public') {
  const response = await fetch(`${REST}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation', 'Content-Profile': profile, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}
async function auth(path: string, body: unknown) {
  const response = await fetch(`${AUTH}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}

type Session = { access_token: string; refresh_token: string; user: { id: string } };
let session: Session;
let clubs = 0;

const signUp = () => auth('/signup', { email: `${randomUUID()}@example.com`, password: 'senha-descartavel', data: { full_name: 'Ana' } });
const refresh = () => auth('/token?grant_type=refresh_token', { refresh_token: session.refresh_token });
const writes = {
  table: () => rest('PATCH', `/profiles?id=eq.${session.user.id}&select=id`, session.access_token, { bio: randomUUID() }),
  rpc: () => rest('POST', '/rpc/create_club', session.access_token, { club_name: 'Clube', club_slug: `clube-${++clubs}-${randomUUID().slice(0, 8)}` }),
  service: () => rest('POST', '/games', SERVICE, { id: randomUUID(), title: 'Jogo', duration_hours: 1 }),
  graphql: () => rest('POST', '/rpc/graphql', SERVICE, { query: 'mutation { insertIntogamesCollection(objects: [{ title: "Jogo", duration_hours: "1" }]) { affectedCount } }' }, 'graphql_public'),
};

async function keepsApiConnected(file: string, extra: string[] = []) {
  const since = new Date().toISOString();
  apply(file, extra);
  await writes.service();
  const { stdout, stderr } = spawnSync('docker', ['logs', '--since', since, env('CUTOVER_REST_CONTAINER')], { encoding: 'utf8' });
  assert.match(stdout + stderr, /Config reloaded/);
  assert.doesNotMatch(stdout + stderr, /terminating connection/, `${file} cut PostgREST off: a reload that loses its session drops the gate`);
}

const POSTGREST_BACKOFF_SECONDS = 90;
async function until(what: string, check: () => Promise<boolean>, seconds = 15) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
    if (await check().catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.fail(`timed out waiting until ${what}`);
}
const answersWith = (code: string) => until(`PostgREST answers ${code}`, async () => (await writes.service()).body?.message === code, POSTGREST_BACKOFF_SECONDS);

async function assertWritable() {
  for (const [name, write] of Object.entries(writes)) {
    const { status, body } = await write();
    assert.ok(status >= 200 && status < 300, `${name}: ${status} ${JSON.stringify(body)}`);
    if (name === 'table') assert.equal(body.length, 1);
    if (name === 'graphql') assert.equal(body.data?.insertIntogamesCollection.affectedCount, 1, JSON.stringify(body));
  }
}
async function assertRefused(expected: typeof FROZEN) {
  for (const [name, write] of Object.entries(writes)) {
    const { status, body } = await write();
    assert.equal(status, 400, `${name}: ${JSON.stringify(body)}`);
    assert.deepEqual(describeServerError(body), expected, name);
  }
}

async function assertRefusedWithoutTheGate() {
  const games = await gameCount();
  const counters = writeCounters();
  await overFreeze("ALTER ROLE authenticator RESET pgrst.db_pre_request; NOTIFY pgrst, 'reload config'");
  await until('PostgREST drops the gate', async () => (await writes.service()).body?.code === '42501');
  for (const name of ['table', 'rpc', 'service'] as const) {
    const { status, body } = await writes[name]();
    assert.equal(status, 403, `${name}: ${JSON.stringify(body)}`);
    assert.equal(body.message, 'permission denied for schema public', name);
  }
  const graphql = await writes.graphql();
  assert.deepEqual(graphql.body, { data: null, errors: [{ message: 'Unknown type Mutation' }] }, 'pg_graphql hides the tables of a schema the role cannot use');
  assert.equal((await rest('GET', '/games?select=id&limit=1', SERVICE)).body.code, '42501');
  assert.equal(state(), 'incomplete');
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.deepEqual(writeCounters(), counters);
  assert.equal(await gameCount(), games);
  apply('freeze.sql');
}

const RESTARTS = 3;
async function assertRestartsCommitNothing(t: TestContext, code: string) {
  const games = await gameCount();
  const answers: Record<string, number> = {};
  let stop = false;
  const writers = Array.from({ length: 8 }, async () => {
    while (!stop) {
      const answer = await writes.service().catch(() => null);
      const key = answer ? `${answer.status} ${answer.body?.message ?? answer.body?.code ?? ''}` : 'no answer';
      answers[key] = (answers[key] ?? 0) + 1;
      if (!answer || answer.status >= 500) await new Promise((resolve) => setTimeout(resolve, 20));
    }
  });
  const commits = () => Object.keys(answers).filter((answer) => answer.startsWith('2'));
  const refusals = () => (answers[`400 ${code}`] ?? 0) + (answers['403 permission denied for schema public'] ?? 0);
  try {
    for (let cycle = 0; cycle < RESTARTS; cycle++) {
      execFileSync('docker', ['restart', env('CUTOVER_DB_CONTAINER')], { stdio: 'ignore' });
      await until('Postgres is back', async () => (await direct('SELECT 1')).length === 1);
      const before = refusals();
      await until('PostgREST reaches the database again', async () => refusals() > before + 200 || commits().length > 0, POSTGREST_BACKOFF_SECONDS);
    }
  } finally {
    stop = true;
    await Promise.all(writers);
  }
  t.diagnostic(JSON.stringify(answers));
  assert.deepEqual(commits(), []);
  assert.equal(await gameCount(), games);
  assert.equal((await signUp()).status, 500);
  apply('freeze.sql');
  await answersWith(code);
}

before(async () => {
  const created = await signUp();
  assert.equal(created.status, 200, JSON.stringify(created.body));
  session = created.body;
});

after(() => {
  run('unfreeze.sql', ALLOW_AFTER_MOVE);
});

test('before the freeze members, RPCs, the service role and Auth all write', async () => {
  assert.equal(state(), 'open');
  await assertWritable();
  const renewed = await refresh();
  assert.equal(renewed.status, 200);
  session = renewed.body;
});

test('moved.sql refuses a database that is not frozen', () => {
  const result = run('moved.sql');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /run freeze\.sql first/);
  assert.equal(state(), 'open');
});

test('freeze.sql refuses another pre-request hook in either scope and changes nothing', async () => {
  await direct('CREATE FUNCTION public.foreign_hook() RETURNS void LANGUAGE sql AS $$ SELECT $$');
  try {
    for (const scope of ['', 'IN DATABASE postgres']) {
      await direct(`ALTER ROLE authenticator ${scope} SET pgrst.db_pre_request = 'public.foreign_hook'`);
      try {
        const before = await settings();
        const result = run('freeze.sql');
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /another pre-request hook: pgrst\.db_pre_request=public\.foreign_hook/);
        assert.deepEqual(await settings(), before);
        assert.deepEqual(await direct("SELECT to_regnamespace('cutover') AS schema"), [{ schema: null }]);
        apply('unfreeze.sql');
        assert.deepEqual(await settings(), before, 'the undo leaves a foreign hook alone');
      } finally {
        await direct(`ALTER ROLE authenticator ${scope} RESET pgrst.db_pre_request`);
      }
    }
  } finally {
    await direct('DROP FUNCTION public.foreign_hook()');
  }
  await until('the API recovers', async () => (await writes.service()).status === 201);
  await assertWritable();
});

test('freeze.sql refuses and changes nothing while PostgREST cannot hear the reload', async () => {
  const before = await settings();
  execFileSync('docker', ['stop', env('CUTOVER_REST_CONTAINER')], { stdio: 'ignore' });
  try {
    const result = run('freeze.sql');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /PostgREST is not listening/);
    assert.deepEqual(await settings(), before);
    assert.equal(state(), 'open');
  } finally {
    execFileSync('docker', ['start', env('CUTOVER_REST_CONTAINER')], { stdio: 'ignore' });
  }
  await until('the API recovers', async () => (await writes.service()).status === 201);
});

test('the writing scripts refuse a pooled connection and change nothing', async () => {
  const before = await settings();
  const pooled = new URL(DB);
  pooled.hostname = 'aws-0-ca-central-1.pooler.supabase.com';
  pooled.searchParams.set('hostaddr', '127.0.0.1');
  for (const file of ['freeze.sql', 'moved.sql', 'unfreeze.sql']) {
    const result = run(file, [], pooled.toString());
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not through a pooler: nothing was changed/);
  }
  assert.deepEqual(await settings(), before);
  assert.equal(state(), 'open');
});

test('freeze.sql refuses while a role has its own writable default', async () => {
  await direct('ALTER ROLE service_role SET default_transaction_read_only = off');
  try {
    const result = run('freeze.sql');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /ignore a read-only database: service_role/);
    assert.equal(state(), 'open');
  } finally {
    await direct('ALTER ROLE service_role RESET default_transaction_read_only');
  }
});

test('a freeze that dies before closing sessions is incomplete while an older one can write, and a second run finishes it', async () => {
  const access = await publicAccess();
  const old = await connected({ connectionString: urlAs('supabase_auth_admin') });
  try {
    freezeUntilItClosesSessions();
    await old.query("INSERT INTO auth.users(id, email) VALUES (gen_random_uuid(), 'depois@example.com')");
    assert.equal(state(), 'incomplete');
    assert.match(olderThanFreeze(), /supabase_auth_admin/);
    apply('freeze.sql');
    assert.equal(state(), 'frozen');
    await assert.rejects(old.query('SELECT 1'));

    await overFreeze('COMMENT ON SCHEMA cutover IS NULL');
    assert.equal(state(), 'incomplete', 'without its start time the freeze cannot tell which sessions are old');
    apply('freeze.sql');
    assert.equal(state(), 'frozen');
  } finally {
    await old.end().catch(() => undefined);
    apply('unfreeze.sql');
  }
  assert.deepEqual(await publicAccess(), access);
  await until('the API recovers', async () => (await writes.service()).status === 201);
});

test('freeze.sql fails and names a superuser session it cannot close, until the operator accepts it', async () => {
  const superuser = await connected({ connectionString: urlAs('supabase_admin'), application_name: 'realtime_test' });
  try {
    const result = run('freeze.sql');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /sessions older than it can still write: supabase_admin \(realtime_test\)/);
    assert.equal(state(), 'incomplete');
    assert.equal(olderThanFreeze(), 'supabase_admin (realtime_test)');
    apply('freeze.sql', ALLOW_SUPERUSER);
    assert.equal(state(ALLOW_SUPERUSER), 'frozen');
    assert.equal(state(), 'incomplete');
  } finally {
    await superuser.end();
    apply('unfreeze.sql');
  }
  await until('the API recovers', async () => (await writes.service()).status === 201);
});

test('freeze.sql fails when PostgREST never re-reads its settings, with the older sessions already closed', async () => {
  execFileSync('docker', ['stop', env('CUTOVER_REST_CONTAINER')], { stdio: 'ignore' });
  const deaf = await connected({ connectionString: urlAs('authenticator') });
  const old = await connected({ connectionString: urlAs('supabase_auth_admin') });
  try {
    await deaf.query('LISTEN "pgrst"');
    const result = run('freeze.sql');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /PostgREST did not re-read its settings/);
    await assert.rejects(old.query('SELECT 1'));
    assert.equal(state(), 'frozen');
  } finally {
    await old.end().catch(() => undefined);
    await deaf.end();
    execFileSync('docker', ['start', env('CUTOVER_REST_CONTAINER')], { stdio: 'ignore' });
    apply('unfreeze.sql');
  }
  await until('the API recovers', async () => (await writes.service()).status === 201);
});

test('freeze.sql leaves its own session unable to write', () => {
  const insert = "INSERT INTO public.games(id, title, duration_hours) VALUES (gen_random_uuid(), 'Mesma sessão', 1)";
  const result = run('freeze.sql', ['-c', insert]);
  assert.match(result.stderr, /cannot execute INSERT in a read-only transaction/);
  apply('unfreeze.sql');
});

test('freeze.sql waits for an API transaction that began before it', async () => {
  const url = new URL(DB);
  url.username = 'authenticator';
  const request = new pg.Client({ connectionString: url.toString() });
  await request.connect();
  const id = randomUUID();
  try {
    await request.query('BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');
    await request.query('SET LOCAL ROLE service_role');
    await request.query("INSERT INTO public.games(id, title, duration_hours) VALUES ($1, 'Em voo', 1)", [id]);
    const freeze = spawn('psql', psqlArgs('freeze.sql'), { stdio: 'ignore' });
    const exit = new Promise<string>((resolve) => freeze.on('close', (code) => resolve(`exit ${code}`)));
    const pause = new Promise<string>((resolve) => setTimeout(resolve, 5000, 'still waiting'));
    assert.equal(await Promise.race([exit, pause]), 'still waiting');
    await request.query('COMMIT');
    assert.equal(await exit, 'exit 0');
    assert.equal((await direct('SELECT FROM public.games WHERE id = $1', [id])).length, 1);
  } finally {
    await request.end();
    apply('unfreeze.sql');
  }
  await until('the API recovers', async () => (await writes.service()).status === 201);
});

let original: Awaited<ReturnType<typeof settings>>;
let originalAccess: Awaited<ReturnType<typeof publicAccess>>;

test('freeze.sql lands under concurrent writers, even with the PostgREST listener down: nothing commits once it returns', async () => {
  original = await settings();
  originalAccess = await publicAccess();
  const open = new pg.Client({ connectionString: DB });
  open.on('error', () => undefined);
  await open.connect();
  const uncommitted = randomUUID();
  await open.query('BEGIN');
  await open.query("INSERT INTO public.games(id, title, duration_hours) VALUES ($1, 'Aberta', 1)", [uncommitted]);

  await until('PostgREST listens', async () => (await direct(`SELECT FROM pg_stat_activity WHERE ${LISTENER}`)).length === 1);
  let frozen = false;
  let stop = false;
  let committedBefore = 0;
  const committedAfter: string[] = [];
  let refusals = 0;
  const writers = Array.from({ length: 8 }, async () => {
    while (!stop) {
      const startedFrozen = frozen;
      const answer = await writes.service().catch(() => null);
      if (answer?.status === 201) {
        if (startedFrozen) committedAfter.push(answer.body[0].id);
        else committedBefore++;
      } else if (startedFrozen && answer?.body?.message === 'clube_frozen') refusals++;
    }
  });
  let status: unknown;
  let atFreeze = 0;
  try {
    await until('the writers are writing', async () => committedBefore > 20);
    await direct(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE ${LISTENER}`);
    const freeze = spawn('psql', psqlArgs('freeze.sql'), { stdio: 'ignore' });
    status = await new Promise((resolve) => freeze.on('close', resolve));
    frozen = true;
    atFreeze = await gameCount();
    await until('the writers reach the gate', async () => refusals > 50);
  } finally {
    stop = true;
    await Promise.all(writers);
  }

  assert.equal(status, 0);
  assert.deepEqual(committedAfter, []);
  assert.equal(await gameCount(), atFreeze);
  await assert.rejects(open.query('COMMIT'));
  assert.deepEqual(await direct('SELECT id FROM public.games WHERE id = $1', [uncommitted]), []);
});

test('while frozen every API and Auth write is refused and no write counter moves', async () => {
  assert.equal(state(), 'frozen');
  const before = writeCounters();
  assert.ok(before.some((line) => /^public\|games\|[1-9]/.test(line)), before.join('\n'));
  await assertRefused(FROZEN);
  const read = await rest('GET', '/games?select=id&limit=1', SERVICE);
  assert.deepEqual(describeServerError(read.body), FROZEN, 'the gate covers reads through the API too');
  assert.deepEqual(describeServerError((await rest('GET', '/games?select=id&limit=1', null)).body), FROZEN);
  assert.equal((await refresh()).status, 500);
  assert.equal((await signUp()).status, 500);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.deepEqual(writeCounters(), before);
});

test('while frozen direct SQL cannot write, and a snapshot like the copy still reads', async () => {
  await assert.rejects(direct("INSERT INTO public.games(id, title, duration_hours) VALUES (gen_random_uuid(), 'Direto', 1)"), { code: '25006' });
  await assert.rejects(direct('CREATE TABLE public.leak(id int)'), { code: '25006' });
  const db = new pg.Client({ connectionString: DB });
  await db.connect();
  try {
    await db.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    assert.equal((await db.query('SELECT id FROM public.profiles WHERE id = $1', [session.user.id])).rowCount, 1);
  } finally {
    await db.end();
  }
});

test('the gate survives a PostgREST restart and a second freeze.sql, which spares the sessions opened since the first', async () => {
  const before = await settings();
  const copy = await connected({ application_name: 'supabase-to-neon' });
  await copy.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await copy.query('SELECT count(*) FROM public.games');
  execFileSync('docker', ['restart', env('CUTOVER_REST_CONTAINER')], { stdio: 'ignore' });
  await answersWith('clube_frozen');
  await keepsApiConnected('freeze.sql');
  assert.deepEqual(await settings(), before);
  assert.equal(state(), 'frozen');
  await answersWith('clube_frozen');
  await assertRefused(FROZEN);
  await copy.query('SELECT count(*) FROM public.games');
  await copy.end();
});

test('while frozen the API cannot write even without the gate', () => assertRefusedWithoutTheGate());

test('while frozen a database restart with PostgREST up commits nothing', (t) => assertRestartsCommitNothing(t, 'clube_frozen'));

test('moved.sql, run twice, changes what old apps read and keeps the freeze', async () => {
  apply('moved.sql');
  await assertRefused(MOVED);
  await keepsApiConnected('moved.sql');
  assert.equal(state(), 'moved');
  await assertRefused(MOVED);
  assert.equal((await refresh()).status, 500);
  apply('freeze.sql');
  assert.equal(state(), 'moved', 'repairing the freeze keeps the message');
  await assertRefused(MOVED);
});

test('once moved the API cannot write even without the gate', () => assertRefusedWithoutTheGate());

test('once moved a database restart with PostgREST up commits nothing', (t) => assertRestartsCommitNothing(t, 'clube_moved'));

test('unfreeze.sql refuses to reopen a moved database', async () => {
  const before = await settings();
  const result = run('unfreeze.sql');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /moved\.sql already ran/);
  assert.deepEqual(await settings(), before);
  assert.equal(state(), 'moved');
  await assertRefused(MOVED);
});

test('unfreeze.sql, told so and run twice, restores every write, the same session and the original settings', async () => {
  const readOnly = new pg.Client({ connectionString: DB });
  readOnly.on('error', () => undefined);
  await readOnly.connect();
  try {
    await assertRefused(MOVED);
    await keepsApiConnected('unfreeze.sql', ALLOW_AFTER_MOVE);
    await assert.rejects(readOnly.query('SELECT 1'), 'a pooled session opened while frozen would stay read-only');
  } finally {
    await readOnly.end();
  }
  apply('unfreeze.sql');
  assert.equal(state(), 'open');
  assert.deepEqual(await settings(), original);
  assert.deepEqual(await publicAccess(), originalAccess);
  assert.deepEqual(await direct("SELECT to_regnamespace('cutover') AS schema"), [{ schema: null }]);
  await until('the API recovers', async () => (await writes.service()).status === 201);
  await assertWritable();
  const renewed = await refresh();
  assert.equal(renewed.status, 200, JSON.stringify(renewed.body));
  assert.equal(renewed.body.user.id, session.user.id);
  assert.equal((await signUp()).status, 200);
});
