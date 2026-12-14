import assert from 'node:assert/strict';
import net from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { inspect } from 'node:util';
import pg from 'pg';
import { catalogPoolConfig } from '../../apps/web/src/lib/catalog-pool';

const SECRET = 'fictitious-s3cret-pw';
const NEON_POOLER = 'ep-quiet-forest-a1b2c3d4-pooler.sa-east-1.aws.neon.tech';
const NEON_POOLER_CELL = 'ep-quiet-forest-a1b2c3d4-pooler.c-2.sa-east-1.aws.neon.tech';
const ROLE_OPTION = '-c role=catalog_app';

type Startup = { sslRequest: true } | { params: Record<string, string> };

const server = {
  port: 0,
  rejectRoleOption: false,
  startups: [] as Startup[],
  dialed: [] as string[],
  instance: undefined as net.Server | undefined,
};

function message(type: string, body: Buffer) {
  const head = Buffer.alloc(5);
  head.write(type, 0, 'latin1');
  head.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
}

const cstring = (text: string) => Buffer.from(`${text}\0`, 'utf8');
const int32 = (value: number) => { const b = Buffer.alloc(4); b.writeInt32BE(value); return b; };
const int16 = (value: number) => { const b = Buffer.alloc(2); b.writeInt16BE(value); return b; };

function fatal(code: string, text: string) {
  return message('E', Buffer.concat([cstring(`SFATAL`), cstring('VFATAL'), cstring(`C${code}`), cstring(`M${text}`), Buffer.from([0])]));
}

function userRow(user: string) {
  const value = Buffer.from(user, 'utf8');
  return Buffer.concat([
    message('T', Buffer.concat([int16(1), cstring('current_user'), int32(0), int16(0), int32(25), int16(-1), int32(-1), int16(0)])),
    message('D', Buffer.concat([int16(1), int32(value.length), value])),
    message('C', cstring('SELECT 1')),
    message('Z', Buffer.from('I')),
  ]);
}

function serve(socket: net.Socket) {
  let pending = Buffer.alloc(0);
  let user = '';
  let started = false;
  socket.on('error', () => {});
  socket.on('data', chunk => {
    pending = Buffer.concat([pending, chunk]);
    while (true) {
      if (!started) {
        if (pending.length < 4) return;
        const length = pending.readInt32BE(0);
        if (pending.length < length) return;
        const packet = pending.subarray(0, length);
        pending = pending.subarray(length);
        if (packet.readInt32BE(4) === 80877103) {
          server.startups.push({ sslRequest: true });
          socket.write('N');
          continue;
        }
        const fields = packet.subarray(8, length - 1).toString('utf8').split('\0');
        const params: Record<string, string> = {};
        for (let i = 0; i + 1 < fields.length; i += 2) params[fields[i]] = fields[i + 1];
        server.startups.push({ params });
        if (server.rejectRoleOption && /\brole\b/.test(params.options ?? '')) {
          socket.end(fatal('08P01', 'unsupported startup parameter in options: role'));
          return;
        }
        user = params.user;
        started = true;
        socket.write(Buffer.concat([
          message('R', int32(0)),
          message('K', Buffer.concat([int32(1), int32(2)])),
          message('Z', Buffer.from('I')),
        ]));
        continue;
      }
      if (pending.length < 5) return;
      const length = pending.readInt32BE(1) + 1;
      if (pending.length < length) return;
      const type = String.fromCharCode(pending[0]);
      pending = pending.subarray(length);
      if (type === 'X') { socket.end(); return; }
      if (type === 'Q') socket.write(userRow(user));
    }
  });
}

function dialFakeServer() {
  const socket = new net.Socket();
  const connect = socket.connect.bind(socket);
  socket.connect = ((port: number, host: string) => {
    server.dialed.push(host);
    return connect(server.port, '127.0.0.1');
  }) as typeof socket.connect;
  return socket;
}

async function connectAs(url: string) {
  const pool = new pg.Pool({ ...catalogPoolConfig(url), stream: dialFakeServer });
  try {
    const { rows } = await pool.query('SELECT current_user');
    return rows[0].current_user as string;
  } finally {
    await pool.end();
  }
}

function onlyStartup() {
  assert.equal(server.startups.length, 1);
  const startup = server.startups[0];
  assert.ok('params' in startup, 'pg sent a startup message');
  return startup.params;
}

function assertNoCredentials(error: unknown) {
  const shown = `${inspect(error)} ${String(error)} ${(error as Error)?.stack ?? ''}`;
  assert.ok(!shown.includes(SECRET), 'the error does not show the password');
  assert.ok(!shown.includes(NEON_POOLER), 'the error does not show the connection string');
}

before(async () => {
  server.instance = net.createServer(serve);
  await new Promise<void>(resolve => server.instance!.listen(0, '127.0.0.1', resolve));
  server.port = (server.instance.address() as net.AddressInfo).port;
});

after(() => new Promise<void>(resolve => server.instance!.close(() => resolve())));

beforeEach(() => {
  server.rejectRoleOption = false;
  server.startups = [];
  server.dialed = [];
});

for (const host of [NEON_POOLER, NEON_POOLER_CELL]) {
  test(`catalog_web connects through the Neon pooler at ${host} without a role option`, async () => {
    server.rejectRoleOption = true;
    const user = await connectAs(`postgresql://catalog_web:${SECRET}@${host}/clube-cgdb`);
    assert.equal(user, 'catalog_web');
    assert.deepEqual(server.dialed, [host]);
    const params = onlyStartup();
    assert.equal(params.user, 'catalog_web');
    assert.equal(params.options, undefined, 'no startup options reach the Neon pooler');
    assert.equal(params.statement_timeout, '5000', 'the statement timeout still travels in the startup packet');
  });
}

test('the Neon pooler still gets TLS when the URL asks for verify-full', async () => {
  server.rejectRoleOption = true;
  await assert.rejects(
    connectAs(`postgresql://catalog_web:${SECRET}@${NEON_POOLER}/clube-cgdb?sslmode=verify-full`),
    /does not support SSL/,
  );
  assert.deepEqual(server.startups, [{ sslRequest: true }]);
});

test('a ?host= parameter that sends pg to the Neon pooler counts as the Neon pooler', async () => {
  server.rejectRoleOption = true;
  const user = await connectAs(`postgresql://catalog_web:${SECRET}@db.example.test/clube-cgdb?host=${NEON_POOLER}`);
  assert.equal(user, 'catalog_web');
  assert.deepEqual(server.dialed, [NEON_POOLER]);
  assert.equal(onlyStartup().options, undefined);
});

for (const [label, url] of [
  ['the Neon owner', `postgresql://neondb_owner:${SECRET}@${NEON_POOLER}/clube-cgdb?sslmode=verify-full`],
  ['a login only named like catalog_web', `postgresql://catalog_web_admin:${SECRET}@${NEON_POOLER}/clube-cgdb`],
  ['a ?user= parameter that replaces catalog_web', `postgresql://catalog_web:${SECRET}@${NEON_POOLER}/clube-cgdb?user=neondb_owner`],
  ['a URL with no login', `postgresql://${NEON_POOLER}/clube-cgdb`],
] as const) {
  test(`the Neon pooler refuses ${label} before connecting, without showing credentials`, () => {
    let thrown: unknown;
    try {
      catalogPoolConfig(url);
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown instanceof Error, 'catalogPoolConfig refuses the URL');
    assert.match(thrown.message, /catalog_web/);
    assertNoCredentials(thrown);
  });
}

for (const [label, url, dialed] of [
  ['a local URL', 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', '127.0.0.1'],
  ['the Supabase session pooler', `postgresql://postgres.abcdefghijklmnop:${SECRET}@aws-0-sa-east-1.pooler.supabase.com:5432/postgres`, 'aws-0-sa-east-1.pooler.supabase.com'],
  ['a direct Supabase host', `postgresql://catalog_web:${SECRET}@db.abcdefghijklmnop.supabase.co:5432/postgres`, 'db.abcdefghijklmnop.supabase.co'],
  ['a direct Neon host', `postgresql://catalog_web:${SECRET}@ep-quiet-forest-a1b2c3d4.sa-east-1.aws.neon.tech/clube-cgdb`, 'ep-quiet-forest-a1b2c3d4.sa-east-1.aws.neon.tech'],
  ['a Neon pooler name followed by another domain', `postgresql://catalog_web:${SECRET}@${NEON_POOLER}.evil.test/clube-cgdb`, `${NEON_POOLER}.evil.test`],
  ['a Neon pooler name used as the login', `postgresql://${NEON_POOLER}:${SECRET}@db.example.test/clube-cgdb`, 'db.example.test'],
  ['a Neon pooler name in another parameter', `postgresql://catalog_web:${SECRET}@db.example.test/clube-cgdb?application_name=${NEON_POOLER}`, 'db.example.test'],
  ['a ?host= parameter that moves pg off the Neon pooler', `postgresql://catalog_web:${SECRET}@${NEON_POOLER}/clube-cgdb?host=db.example.test`, 'db.example.test'],
] as const) {
  test(`${label} keeps the catalog_app role option and the timeouts`, async () => {
    await connectAs(url);
    assert.deepEqual(server.dialed, [dialed]);
    const params = onlyStartup();
    assert.equal(params.options, ROLE_OPTION);
    assert.equal(params.statement_timeout, '5000');
  });
}

test('every URL keeps the pool size and timeouts', () => {
  for (const url of [`postgresql://catalog_web:${SECRET}@${NEON_POOLER}/clube-cgdb`, 'postgresql://postgres@127.0.0.1:54322/postgres']) {
    const { max, connectionTimeoutMillis, statement_timeout } = catalogPoolConfig(url);
    assert.deepEqual({ max, connectionTimeoutMillis, statement_timeout }, { max: 4, connectionTimeoutMillis: 5000, statement_timeout: 5000 });
  }
});

test('a malformed URL is refused without showing its password', () => {
  let thrown: unknown;
  try {
    catalogPoolConfig(`postgresql://catalog_web:${SECRET}@[${NEON_POOLER}/clube-cgdb`);
  } catch (error) {
    thrown = error;
  }
  assert.ok(thrown, 'catalogPoolConfig refuses the URL');
  assertNoCredentials(thrown);
});
