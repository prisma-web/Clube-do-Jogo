import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createCfDataPort } from './adapters/cf-data-port';
import { CATALOG_GAME_COLUMNS, DataClient } from './client';
import { createSupabaseDataPort } from './port';
import type { Database } from './supabase';

const GAME = '44444444-4444-4444-8444-444444444444';
const MEMBER = '11111111-1111-4111-8111-111111111111';
const row = { id: GAME, title: 'Hades' };
const record = { id: GAME, title: 'Hades', igdb_id: null };

function reader(backend: 'cloudflare' | 'supabase', answers: { row?: object | null; api?: Response }) {
  const reads: string[] = [];
  const fetchRow = (async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!url.pathname.includes('/rest/v1/')) return Response.json({}, { status: 401 });
    reads.push(`banco ${url.pathname.split('/rest/v1/')[1]} ${url.searchParams.get('select')}`);
    return Response.json(answers.row ? [answers.row] : []);
  }) as typeof fetch;
  const port =
    backend === 'cloudflare'
      ? createCfDataPort({ apiBaseUrl: 'https://api.clube.test', postgrestUrl: 'https://neon.test/neondb/rest/v1', platform: 'web', fetch: fetchRow })
      : createSupabaseDataPort(createClient<Database>('https://project.supabase.co', 'anon', { global: { fetch: fetchRow }, auth: { persistSession: false, autoRefreshToken: false } }));
  const api = {
    async request(path: string, init?: RequestInit) {
      reads.push(`site ${init?.method} ${path}`);
      return answers.api ?? Response.json({ error: 'Jogo não encontrado.' }, { status: 404 });
    },
  };
  const client = new DataClient({ port, api });
  return { reads, read: (userId = '') => client.readGame({ gameId: GAME, userId, isDemo: false }) };
}

const SITE = `site GET /api/catalog/games/${GAME}`;
const VISITOR_ROW = `banco games ${CATALOG_GAME_COLUMNS}`;

test('in Cloudflare mode a visitor opens a catalog game without the club database', async () => {
  const { read, reads } = reader('cloudflare', { row, api: Response.json(record) });
  assert.deepEqual(await read(), record);
  assert.deepEqual(reads, [SITE]);
});

test('in Cloudflare mode a visitor still opens an old game that has no catalog record', async () => {
  const { read, reads } = reader('cloudflare', { row });
  assert.deepEqual(await read(), row);
  assert.deepEqual(reads, [SITE, VISITOR_ROW]);
});

test('in Cloudflare mode a failed catalog read does not move to the club database', async () => {
  const { read, reads } = reader('cloudflare', { row, api: Response.json({ error: 'x' }, { status: 503 }) });
  await assert.rejects(read());
  assert.deepEqual(reads, [SITE]);
});

test('in Cloudflare mode a member reads the same row as before and asks the site only for a game the club has never used', async () => {
  const known = reader('cloudflare', { row });
  assert.deepEqual(await known.read(MEMBER), row);
  assert.deepEqual(known.reads, ['banco games *']);
  const fresh = reader('cloudflare', { row: null, api: Response.json(record) });
  assert.deepEqual(await fresh.read(MEMBER), record);
  assert.deepEqual(fresh.reads, ['banco games *', SITE]);
  const unknown = reader('cloudflare', { row: null });
  assert.equal(await unknown.read(MEMBER), null);
});

test('without Cloudflare every game is read from the database alone', async () => {
  for (const [userId, columns] of [['', CATALOG_GAME_COLUMNS], [MEMBER, '*']]) {
    for (const answer of [row, null]) {
      const { read, reads } = reader('supabase', { row: answer });
      assert.deepEqual(await read(userId), answer);
      assert.deepEqual(reads, [`banco games ${columns}`]);
    }
  }
});
