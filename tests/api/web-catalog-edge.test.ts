import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, test } from 'node:test';
import { promisify } from 'node:util';
import { ApiError, createDataClient, DataError, type DataClient } from '@clube-do-jogo/data';
import type { DiscoverSource } from '@clube-do-jogo/domain';
import { catalogEdgeOrigin, catalogVisitorEdge, webApiTransport } from '../../apps/web/src/lib/catalog-edge';

const EDGE = 'https://edge.clube.test';
const PAGE = { items: [{ game: { id: 'g-1', title: 'Hades' } }], hasMore: false };

type Call = { url: string; init: RequestInit | undefined };
type Reply = Response | Error | ((call: Call) => Response | Promise<Response>);

const realFetch = globalThis.fetch;
let calls: Call[] = [];

function serve(...replies: Reply[]) {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init };
    calls.push(call);
    const reply = replies.shift() ?? Response.json(PAGE);
    if (reply instanceof Error) throw reply;
    return typeof reply === 'function' ? reply(call) : reply;
  }) as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

type Session = { sessionKnown: boolean; userId: string | null; clubId: string | null; isDemo: boolean };
const VISITOR: Session = { sessionKnown: true, userId: null, clubId: null, isDemo: false };

function client(session: Session, edge: string | null = EDGE): DataClient {
  return createDataClient({ api: webApiTransport(catalogVisitorEdge(session, edge)), clubId: session.clubId });
}

const read = (dataClient: DataClient, source: DiscoverSource = 'rated', filters = {}) =>
  dataClient.readDiscoveryPage({ userId: '', isDemo: false, source, filters, offset: 0, limit: 24 });

const refusedWith = (status: number) => (error: unknown) =>
  error instanceof DataError && error.cause instanceof ApiError && error.cause.code === String(status);

const where = () => calls.map(({ url }) => url.split('?')[0]);

describe('NEXT_PUBLIC_CATALOG_EDGE_URL', () => {
  for (const value of ['https://edge.clube.test', 'https://edge.clube.test/', 'https://EDGE.clube.test']) {
    test(`${value} is the bare HTTPS origin of the Worker`, () => {
      assert.equal(catalogEdgeOrigin(value), EDGE);
    });
  }

  test('a port is kept', () => {
    assert.equal(catalogEdgeOrigin('https://edge.clube.test:8443'), 'https://edge.clube.test:8443');
  });

  for (const value of [
    undefined,
    '',
    'not a url',
    'edge.clube.test',
    'https:edge.clube.test',
    'https://edge.clube.test/v1/..',
    'https://@edge.clube.test',
    'http://edge.clube.test',
    'http://localhost:8787',
    'wss://edge.clube.test',
    'https://edge.clube.test/v1',
    'https://edge.clube.test/v1/catalog/discover',
    'https://user:pass@edge.clube.test',
    'https://user@edge.clube.test',
    'https://edge.clube.test?x=1',
    'https://edge.clube.test/?',
    'https://edge.clube.test#top',
    'https://edge.clube.test/#',
    'https://[::1]',
    'https://[2001:db8::1]:8443',
  ]) {
    test(`${JSON.stringify(value)} leaves the edge off`, () => {
      assert.equal(catalogEdgeOrigin(value), null);
    });
  }

  test('the build reads the variable', async () => {
    const saved = process.env.NEXT_PUBLIC_CATALOG_EDGE_URL;
    process.env.NEXT_PUBLIC_CATALOG_EDGE_URL = 'https://edge.clube.test/';
    try {
      const { catalogEdge } = await import(`../../apps/web/src/lib/catalog-edge.ts?env=${Date.now()}`);
      assert.equal(catalogEdge, EDGE);
    } finally {
      if (saved === undefined) delete process.env.NEXT_PUBLIC_CATALOG_EDGE_URL;
      else process.env.NEXT_PUBLIC_CATALOG_EDGE_URL = saved;
    }
  });
});

describe('who reads the catalog from the edge', () => {
  test('a known visitor with no club, on a configured build', () => {
    assert.equal(catalogVisitorEdge(VISITOR, EDGE), EDGE);
  });

  for (const [label, session, edge] of [
    ['an unconfigured build', VISITOR, null],
    ['a session not yet known', { ...VISITOR, sessionKnown: false }, EDGE],
    ['a signed-in member', { ...VISITOR, userId: 'member-1' }, EDGE],
    ['a club scope', { ...VISITOR, clubId: 'club-1' }, EDGE],
    ['the demo', { ...VISITOR, isDemo: true }, EDGE],
  ] as const) {
    test(`not ${label}`, () => {
      assert.equal(catalogVisitorEdge(session, edge), null);
    });
  }

  for (const [label, env] of [
    ['local development', { NODE_ENV: 'development' }],
    ['a local preview build', { NEXT_PUBLIC_LOCAL_PREVIEW_BUILD: '1', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' }],
  ] as const) {
    test(`not ${label}`, () => {
      const saved = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
      Object.assign(process.env, env);
      try {
        assert.equal(catalogVisitorEdge(VISITOR, EDGE), null);
      } finally {
        for (const [key, value] of Object.entries(saved)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    });
  }
});

describe('the DataClient of a web visitor', () => {
  test('reads the public discover listing from the Worker with only its public parameters and no credentials', async () => {
    serve();
    const page = await read(client(VISITOR), 'rated', { search: ' hades ', genre: 12, platform: 6, year: 2020 });
    assert.deepEqual(page, PAGE);
    assert.equal(calls.length, 1);
    const url = new URL(calls[0].url);
    assert.equal(url.origin + url.pathname, `${EDGE}/v1/catalog/discover`);
    assert.deepEqual(Object.fromEntries(url.searchParams), { source: 'rated', offset: '0', limit: '24', q: 'hades', genre: '12', platform: '6', year: '2020' });
    const init = calls[0].init ?? {};
    assert.equal(init.method, 'GET');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.headers, undefined);
    assert.equal(init.body, undefined);
  });

  for (const source of ['popular', 'recent', 'anticipated', 'rated', 'announced'] as const) {
    test(`${source} goes to the Worker`, async () => {
      serve();
      await read(client(VISITOR), source);
      assert.deepEqual(where(), [`${EDGE}/v1/catalog/discover`]);
    });
  }

  for (const source of ['friends', 'ranking'] as const) {
    test(`${source} stays on the site`, async () => {
      serve();
      await read(client(VISITOR), source);
      assert.deepEqual(where(), ['/api/discover']);
    });
  }

  test('a month filter, which the Worker does not take, stays on the site', async () => {
    serve();
    await read(client(VISITOR), 'recent', { month: '2026-01' });
    assert.deepEqual(where(), ['/api/discover']);
  });

  for (const length of [120, 121]) {
    test(`a ${length}-character query reaches the supported backend intact`, async () => {
      const search = 'é'.repeat(length);
      serve();
      assert.deepEqual(await read(client(VISITOR), 'recent', { search }), PAGE);
      assert.deepEqual(where(), [length === 120 ? `${EDGE}/v1/catalog/discover` : '/api/discover']);
      assert.equal(new URL(calls[0].url, EDGE).searchParams.get('q'), search);
    });
  }

  test('a shared origin 429 falls back once to the site and respects its response', async () => {
    const limited = () => Response.json({ error: 'limited' }, { status: 429, headers: { 'x-catalog-cache': 'BYPASS' } });
    serve(limited());
    assert.deepEqual(await read(client(VISITOR)), PAGE);
    assert.deepEqual(where(), [`${EDGE}/v1/catalog/discover`, '/api/discover']);
    serve(limited(), limited());
    await assert.rejects(read(client(VISITOR)), refusedWith(429));
    assert.deepEqual(where(), [`${EDGE}/v1/catalog/discover`, '/api/discover']);
  });

  test('a 5xx from the Worker falls back once to the site with the same request', async () => {
    serve(Response.json({ error: 'catalog_unavailable' }, { status: 503 }));
    assert.deepEqual(await read(client(VISITOR), 'recent', { search: 'hades' }), PAGE);
    assert.deepEqual(where(), [`${EDGE}/v1/catalog/discover`, '/api/discover']);
    assert.equal(calls[1].url, '/api/discover?source=recent&offset=0&limit=24&q=hades');
    assert.deepEqual(calls[1].init, { method: 'GET' });
  });

  test('a network failure falls back once to the site', async () => {
    serve(new TypeError('Failed to fetch'));
    assert.deepEqual(await read(client(VISITOR)), PAGE);
    assert.deepEqual(where(), [`${EDGE}/v1/catalog/discover`, '/api/discover']);
  });

  test('a failing fallback is not retried again', async () => {
    serve(Response.json({}, { status: 502 }), Response.json({ error: 'down' }, { status: 500 }));
    await assert.rejects(read(client(VISITOR)), refusedWith(500));
    assert.equal(calls.length, 2);
  });

  for (const status of [400, 404, 429]) {
    test(`a ${status} from the Worker is the answer, with no retry`, async () => {
      serve(Response.json({ error: 'refused' }, { status }));
      await assert.rejects(read(client(VISITOR)), refusedWith(status));
      assert.deepEqual(where(), [`${EDGE}/v1/catalog/discover`]);
    });
  }

  test('switching accounts follows the session: visitor, member, visitor again', async () => {
    serve();
    await read(client(VISITOR));
    await read(client({ ...VISITOR, userId: 'member-1' }));
    await read(client({ ...VISITOR, userId: 'member-1', clubId: 'club-1' }));
    await read(client(VISITOR));
    assert.deepEqual(where(), [`${EDGE}/v1/catalog/discover`, '/api/discover', '/api/discover', `${EDGE}/v1/catalog/discover`]);
    assert.match(calls[2].url, /[?&]club_id=club-1(&|$)/);
  });

  test('a build without the variable keeps every visitor on the site', async () => {
    serve();
    await read(client(VISITOR, null));
    assert.deepEqual(where(), ['/api/discover']);
  });
});

describe('the visitor transport', () => {
  const request = (path: string, init?: RequestInit) => webApiTransport(EDGE).request(path, init);
  const discover = '/api/discover?source=popular&offset=0&limit=24';

  for (const [label, path, init] of [
    ['another route', '/api/search?q=hades', { method: 'GET' }],
    ['a nested path', '/api/discover/extra?source=popular', { method: 'GET' }],
    ['an absolute URL', `https://clube.test${discover}`, { method: 'GET' }],
    ['a protocol-relative URL', `//evil.test${discover}`, { method: 'GET' }],
    ['a fragment', `${discover}#x`, { method: 'GET' }],
    ['a POST', discover, { method: 'POST' }],
    ['a body', discover, { method: 'GET', body: '{}' }],
    ['an Authorization header', discover, { method: 'GET', headers: { authorization: 'Bearer secret' } }],
    ['any header', discover, { method: 'GET', headers: { accept: 'application/json' } }],
    ['credentials', discover, { method: 'GET', credentials: 'include' }],
    ['a club scope', `${discover}&club_id=club-1`, { method: 'GET' }],
    ['an unknown parameter', `${discover}&anonymous=1`, { method: 'GET' }],
    ['a repeated parameter', `${discover}&q=a&q=b`, { method: 'GET' }],
    ['no source', '/api/discover?offset=0&limit=24', { method: 'GET' }],
    ['a member source', '/api/discover?source=friends', { method: 'GET' }],
    ['an unknown source', '/api/discover?source=secret', { method: 'GET' }],
  ] as const) {
    test(`${label} takes the usual route untouched`, async () => {
      serve();
      await request(path, init);
      assert.deepEqual(calls, [{ url: path, init }]);
    });
  }

  test('a request without init still goes to the Worker', async () => {
    serve();
    await request(discover);
    assert.equal(calls[0].url, `${EDGE}/v1/catalog/discover?source=popular&offset=0&limit=24`);
  });

  test('the caller signal reaches the Worker request', async () => {
    serve();
    const controller = new AbortController();
    await request(discover, { method: 'GET', signal: controller.signal });
    assert.equal(calls[0].init?.signal, controller.signal);
  });

  test('an abort while discarding a 503 response prevents the fallback', async () => {
    const controller = new AbortController();
    serve(new Response(new ReadableStream({ cancel: () => controller.abort() }), { status: 503 }));
    await assert.rejects(request(discover, { method: 'GET', signal: controller.signal }), { name: 'AbortError' });
    assert.equal(calls.length, 1);
  });

  test('an abort is not retried on the site', async () => {
    const controller = new AbortController();
    serve(() => {
      controller.abort();
      throw new DOMException('aborted', 'AbortError');
    });
    await assert.rejects(request(discover, { method: 'GET', signal: controller.signal }), { name: 'AbortError' });
    assert.equal(calls.length, 1);
  });
});

const webDir = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const SUPABASE = "'self' https://project.supabase.co wss://project.supabase.co";
const loadNextConfig = `
const loadConfig = require("next/dist/server/config").default;
const { PHASE_PRODUCTION_BUILD } = require("next/constants");
(async () => {
  const config = await loadConfig(PHASE_PRODUCTION_BUILD, process.cwd(), { silent: true });
  process.stdout.write("\\nHEADERS " + JSON.stringify(await config.headers()) + "\\n");
})().catch((error) => { console.error(error); process.exit(1); });
`;

async function policy(extra: Record<string, string>) {
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '',
    HOME: process.env.HOME ?? '',
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
    NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
    ...extra,
  };
  const { stdout } = await promisify(execFile)(process.execPath, ['-e', loadNextConfig], { cwd: webDir, env });
  const line = stdout.split('\n').find((text) => text.startsWith('HEADERS '));
  assert.ok(line, stdout);
  const rules = JSON.parse(line.slice('HEADERS '.length)) as Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  const csp = rules.find((rule) => rule.source === '/:path*')?.headers.find((header) => header.key === 'Content-Security-Policy')?.value;
  assert.ok(csp);
  return csp.split('; ');
}

const connectSrc = async (extra: Record<string, string>) => {
  const directive = (await policy(extra)).find((part) => part.startsWith('connect-src '));
  assert.ok(directive);
  return directive.slice('connect-src '.length);
};

describe('the CSP generated by the Next config loader', () => {
  test('a valid edge URL adds only its origin to connect-src', async () => {
    assert.equal(await connectSrc({ NEXT_PUBLIC_CATALOG_EDGE_URL: 'https://edge.clube.test/' }), `${SUPABASE} ${EDGE}`);
  });

  test('an invalid edge URL opens nothing', async () => {
    for (const value of ['', 'http://edge.clube.test', 'https://edge.clube.test/v1', 'https://[::1]']) {
      assert.equal(await connectSrc({ NEXT_PUBLIC_CATALOG_EDGE_URL: value }), SUPABASE, value);
    }
  });

  test('beside Cloudflare login a shared origin is listed once', async () => {
    const cf = { NEXT_PUBLIC_CF_API_URL: 'https://edge.clube.test', NEXT_PUBLIC_NEON_DATA_API_URL: 'https://ep-1.neon.test/neondb/rest/v1' };
    assert.equal(
      await connectSrc({ ...cf, NEXT_PUBLIC_CATALOG_EDGE_URL: EDGE }),
      `${SUPABASE} ${EDGE} https://ep-1.neon.test wss://edge.clube.test`,
    );
  });

  test('turning the edge on changes only connect-src', async () => {
    const withoutConnect = (directives: string[]) => directives.filter((part) => !part.startsWith('connect-src '));
    assert.deepEqual(withoutConnect(await policy({ NEXT_PUBLIC_CATALOG_EDGE_URL: EDGE })), withoutConnect(await policy({})));
  });
});
