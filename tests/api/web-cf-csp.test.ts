import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { promisify } from 'node:util';

const webDir = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const SUPABASE = "'self' https://project.supabase.co wss://project.supabase.co";

type Mode = 'production' | 'development';
type Backend = { cf?: string; neon?: string };

const loadNextConfig = `
const loadConfig = require("next/dist/server/config").default;
const { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } = require("next/constants");
(async () => {
  const phase = process.env.NODE_ENV === "development" ? PHASE_DEVELOPMENT_SERVER : PHASE_PRODUCTION_BUILD;
  const config = await loadConfig(phase, process.cwd(), { silent: true });
  process.stdout.write("\\nHEADERS " + JSON.stringify(await config.headers()) + "\\n");
})().catch((error) => { console.error(error); process.exit(1); });
`;

async function policy(mode: Mode, { cf, neon }: Backend) {
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '',
    HOME: process.env.HOME ?? '',
    NODE_ENV: mode,
    NEXT_TELEMETRY_DISABLED: '1',
    NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
    NEXT_PUBLIC_CF_API_URL: cf ?? '',
    NEXT_PUBLIC_NEON_DATA_API_URL: neon ?? '',
  };
  const { stdout } = await promisify(execFile)(process.execPath, ['-e', loadNextConfig], { cwd: webDir, env });
  const line = stdout.split('\n').find((text) => text.startsWith('HEADERS '));
  assert.ok(line, stdout);
  const rules = JSON.parse(line.slice('HEADERS '.length)) as Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  const csp = rules.find((rule) => rule.source === '/:path*')?.headers.find((header) => header.key === 'Content-Security-Policy')?.value;
  assert.ok(csp);
  return csp.split('; ');
}

async function connectSrc(mode: Mode, backend: Backend) {
  const directive = (await policy(mode, backend)).find((part) => part.startsWith('connect-src '));
  assert.ok(directive);
  return directive.slice('connect-src '.length);
}

let fresh = 0;
async function cfBackendFor(mode: Mode, { cf, neon }: Backend) {
  const saved = { node: process.env.NODE_ENV, cf: process.env.NEXT_PUBLIC_CF_API_URL, neon: process.env.NEXT_PUBLIC_NEON_DATA_API_URL };
  const set = (key: string, value: string | undefined) => (value === undefined ? delete process.env[key] : (process.env[key] = value));
  set('NODE_ENV', mode);
  set('NEXT_PUBLIC_CF_API_URL', cf);
  set('NEXT_PUBLIC_NEON_DATA_API_URL', neon);
  try {
    const { cfBackend } = await import(`../../apps/web/src/lib/cf-backend.ts?case=${++fresh}`);
    return cfBackend;
  } finally {
    set('NODE_ENV', saved.node);
    set('NEXT_PUBLIC_CF_API_URL', saved.cf);
    set('NEXT_PUBLIC_NEON_DATA_API_URL', saved.neon);
  }
}

const off: Array<[string, Mode, Backend]> = [
  ['no Cloudflare variables', 'production', {}],
  ['only the Worker URL', 'production', { cf: 'https://api.clube.test' }],
  ['only the Neon Data API URL', 'production', { neon: 'https://ep-1.neon.test/neondb/rest/v1' }],
  ['a Worker URL that does not parse', 'production', { cf: 'not a url', neon: 'https://ep-1.neon.test/neondb/rest/v1' }],
  ['a Neon URL that is not a Data API endpoint', 'production', { cf: 'https://api.clube.test', neon: 'https://ep-1.neon.test/neondb' }],
  ['a Worker URL with credentials', 'production', { cf: 'https://user:pass@api.clube.test', neon: 'https://ep-1.neon.test/neondb/rest/v1' }],
  ['an IPv6 loopback Worker in development', 'development', { cf: 'http://[::1]:8787', neon: 'http://localhost:3001/rest/v1' }],
  ['an IPv6 Neon host in production', 'production', { cf: 'https://api.clube.test', neon: 'https://[2001:db8::1]/rest/v1' }],
  ['loopback HTTP in production', 'production', { cf: 'http://localhost:8787', neon: 'http://127.0.0.1:3001/rest/v1' }],
  ['an HTTP Worker beside an HTTPS Neon in production', 'production', { cf: 'http://api.clube.test', neon: 'https://ep-1.neon.test/neondb/rest/v1' }],
  ['an HTTP Neon beside an HTTPS Worker in production', 'production', { cf: 'https://api.clube.test', neon: 'http://ep-1.neon.test/neondb/rest/v1' }],
  ['non-loopback HTTP in development', 'development', { cf: 'http://api.clube.test:8787', neon: 'http://ep-1.neon.test/neondb/rest/v1' }],
  ['a loopback Worker beside a non-loopback HTTP Neon in development', 'development', { cf: 'http://localhost:8787', neon: 'http://ep-1.neon.test/rest/v1' }],
];

for (const [label, mode, backend] of off) {
  test(`with ${label} the web stays on Supabase and the CSP opens no Cloudflare origin`, async () => {
    assert.equal(await cfBackendFor(mode, backend), null);
    assert.equal(await connectSrc(mode, backend), SUPABASE);
  });
}

test('HTTPS Worker and Neon in production turn Cloudflare on and add their exact origins, ports kept and paths dropped', async () => {
  const backend = { cf: 'https://api.clube.test:8443/edge/', neon: 'https://ep-1.neon.test:4443/neondb/rest/v1' };
  assert.deepEqual(await cfBackendFor('production', backend), {
    apiUrl: 'https://api.clube.test:8443/edge',
    dataApiUrl: 'https://ep-1.neon.test:4443/neondb/rest/v1',
  });
  assert.equal(
    await connectSrc('production', backend),
    `${SUPABASE} https://api.clube.test:8443 https://ep-1.neon.test:4443 wss://api.clube.test:8443`,
  );
});

test('a Worker and Neon on the same origin are listed once', async () => {
  const backend = { cf: 'https://clube.test/api', neon: 'https://clube.test/neondb/rest/v1' };
  assert.deepEqual(await cfBackendFor('production', backend), { apiUrl: 'https://clube.test/api', dataApiUrl: 'https://clube.test/neondb/rest/v1' });
  assert.equal(await connectSrc('production', backend), `${SUPABASE} https://clube.test wss://clube.test`);
});

test('loopback HTTP turns Cloudflare on in development with the ws origin only for the Worker', async () => {
  const backend = { cf: 'http://localhost:8787', neon: 'http://127.0.0.1:3001/rest/v1' };
  assert.deepEqual(await cfBackendFor('development', backend), { apiUrl: 'http://localhost:8787', dataApiUrl: 'http://127.0.0.1:3001/rest/v1' });
  assert.equal(await connectSrc('development', backend), `${SUPABASE} http://localhost:8787 http://127.0.0.1:3001 ws://localhost:8787`);
});

test('HTTPS Worker and Neon also work in development', async () => {
  const backend = { cf: 'https://api.clube.test', neon: 'https://ep-1.neon.test/neondb/rest/v1' };
  assert.deepEqual(await cfBackendFor('development', backend), { apiUrl: 'https://api.clube.test', dataApiUrl: 'https://ep-1.neon.test/neondb/rest/v1' });
  assert.equal(await connectSrc('development', backend), `${SUPABASE} https://api.clube.test https://ep-1.neon.test wss://api.clube.test`);
});

test('turning Cloudflare on changes only connect-src', async () => {
  const withoutConnect = (directives: string[]) => directives.filter((part) => !part.startsWith('connect-src '));
  for (const mode of ['production', 'development'] as const) {
    const on = await policy(mode, { cf: 'https://api.clube.test', neon: 'https://ep-1.neon.test/neondb/rest/v1' });
    assert.deepEqual(withoutConnect(on), withoutConnect(await policy(mode, {})));
    assert.equal(on.filter((part) => part.startsWith('connect-src ')).length, 1);
  }
});
