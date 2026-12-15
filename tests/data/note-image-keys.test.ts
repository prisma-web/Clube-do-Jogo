import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import {
  createSupabaseDataPort,
  createNotesClient,
  NotesConflictError,
  noteImageBytes,
  noteImageColumns,
  offloadNoteImage,
  readNoteImageUrls,
  type ApiTransport,
} from '@clube-do-jogo/data';
import type { LocalNote } from '@clube-do-jogo/domain';

const USER = '0d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f';
const OTHER = '9d3f4c1e-8b9a-4c2d-9e7f-1a2b3c4d5e6f';
const KEY = `notes/${USER}/${'ab'.repeat(32)}.png`;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

type Row = Record<string, unknown>;
type Failure = { code: string; message: string } | null;

function fakeNotes(rows: Row[], refuse: (payload: Row) => Failure = () => null) {
  const writes: Array<{ method: string; payload: Row }> = [];
  const from = () => {
    let method = 'select';
    let payload: Row = {};
    const filters: Array<[string, unknown]> = [];
    const result = () => {
      const failure = method === 'select' ? null : refuse(payload);
      if (failure) return { data: null, error: failure };
      if (method === 'insert') {
        rows.push({ ...payload });
        return { data: { ...payload }, error: null };
      }
      const hits = rows.filter((row) => filters.every(([column, value]) => row[column] === value));
      if (method === 'update') hits.forEach((row) => Object.assign(row, payload));
      return { data: hits.map((row) => ({ ...row })), error: null };
    };
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return query;
      },
      order: () => query,
      insert: (value: Row) => {
        method = 'insert';
        payload = value;
        writes.push({ method, payload: value });
        return query;
      },
      update: (value: Row) => {
        method = 'update';
        payload = value;
        writes.push({ method, payload: value });
        return query;
      },
      single: async () => result(),
      maybeSingle: async () => {
        const { data, error } = result();
        return { data: Array.isArray(data) ? (data[0] ?? null) : data, error };
      },
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return query;
  };
  const supabase = {
    auth: { getSession: async () => ({ data: { session: { user: { id: USER } } }, error: null }) },
    from,
  } as unknown as SupabaseClient;
  return { supabase, writes };
}

function note(overrides: Partial<LocalNote> = {}): LocalNote {
  return { id: 'n1', userId: USER, gameId: 'g1', body: '', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', ...overrides };
}

function row(overrides: Row = {}): Row {
  return { id: 'n1', user_id: USER, game_id: 'g1', body: '', image_data_url: null, created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-01T10:00:00.000Z', ...overrides };
}

test('a keyed note reads back with its key and a legacy note with its data URL', async () => {
  const { supabase } = fakeNotes([row({ image_key: KEY }), row({ id: 'n2', image_data_url: PNG }), row({ id: 'n3', body: 'texto' })]);
  const notes = await createNotesClient({ port: createSupabaseDataPort(supabase) }).read({ userId: USER, isDemo: false, gameId: 'g1' });
  assert.deepEqual(notes.map(({ id, imageKey, imageDataUrl }) => ({ id, imageKey, imageDataUrl })), [
    { id: 'n1', imageKey: KEY, imageDataUrl: undefined },
    { id: 'n2', imageKey: undefined, imageDataUrl: PNG },
    { id: 'n3', imageKey: undefined, imageDataUrl: undefined },
  ]);
});

test('creating a keyed note writes the key and no data URL; legacy inserts stay as before', async () => {
  const { supabase, writes } = fakeNotes([]);
  const client = createNotesClient({ port: createSupabaseDataPort(supabase) });
  const saved = await client.create({ userId: USER, isDemo: false, note: note({ imageKey: KEY }) });
  assert.equal(saved.imageKey, KEY);
  assert.equal(writes[0].payload.image_key, KEY);
  assert.equal(writes[0].payload.image_data_url, null);
  await client.create({ userId: USER, isDemo: false, note: note({ id: 'n2', imageDataUrl: PNG }) });
  assert.equal('image_key' in writes[1].payload, false, 'a legacy insert never names the new column');
  assert.equal(writes[1].payload.image_data_url, PNG);
});

test('re-sending a legacy create after the row moved to the key of the same bytes is idempotent', async () => {
  const bytes = Buffer.from(PNG.split(',')[1], 'base64');
  const movedKey = `notes/${USER}/${createHash('sha256').update(bytes).digest('hex')}.png`;
  const duplicate = { code: '23505', message: 'duplicate key value violates unique constraint "game_notes_pkey"' };
  const { supabase } = fakeNotes([row({ image_key: movedKey })], (payload) => ('id' in payload ? duplicate : null));
  const client = createNotesClient({ port: createSupabaseDataPort(supabase) });
  const saved = await client.create({ userId: USER, isDemo: false, note: note({ imageDataUrl: PNG }) });
  assert.equal(saved.imageKey, movedKey);
  const gif = 'data:image/gif;base64,R0lGODlhAgACAIAAAExpccgKHiH5BAUAAAAALAAAAAACAAIAAAICjFMAOw==';
  await assert.rejects(
    client.create({ userId: USER, isDemo: false, note: note({ imageDataUrl: gif }) }),
    (error: unknown) => error instanceof NotesConflictError && error.kind === 'changed',
  );
});

test('removing the image of a keyed note clears the key', async () => {
  const rows = [row({ body: 'texto', image_key: KEY })];
  const { supabase, writes } = fakeNotes(rows);
  const updated = await createNotesClient({ port: createSupabaseDataPort(supabase) }).update({
    userId: USER, isDemo: false, note: note({ body: 'texto', updatedAt: '2026-12-01T11:00:00.000Z' }), expectedUpdatedAt: '2026-12-01T10:00:00.000Z',
  });
  assert.deepEqual(writes[0].payload, { body: 'texto', image_data_url: null, image_key: null, updated_at: '2026-12-01T11:00:00.000Z' });
  assert.equal(updated.imageKey, undefined);
  assert.equal(rows[0].image_key, null);
});

test('before the column exists, a text edit retries without it instead of failing', async () => {
  const missing = { code: 'PGRST204', message: "Could not find the 'image_key' column of 'game_notes' in the schema cache" };
  const rows = [row({ body: 'texto' })];
  const { supabase, writes } = fakeNotes(rows, (payload) => ('image_key' in payload ? missing : null));
  const updated = await createNotesClient({ port: createSupabaseDataPort(supabase) }).update({
    userId: USER, isDemo: false, note: note({ body: 'novo', updatedAt: '2026-12-01T11:00:00.000Z' }), expectedUpdatedAt: '2026-12-01T10:00:00.000Z',
  });
  assert.equal(updated.body, 'novo');
  assert.deepEqual(writes.map((write) => 'image_key' in write.payload), [true, false]);
});

test('a key outside the author folder, or a key beside a data URL, is refused before any write', async () => {
  const { supabase, writes } = fakeNotes([]);
  const client = createNotesClient({ port: createSupabaseDataPort(supabase) });
  await assert.rejects(client.create({ userId: USER, isDemo: false, note: note({ imageKey: KEY.replace(USER, OTHER) }) }), /imagem da anotação é inválida/);
  await assert.rejects(client.create({ userId: USER, isDemo: false, note: note({ imageKey: KEY, imageDataUrl: PNG }) }), /imagem da anotação é inválida/);
  assert.equal(writes.length, 0);
});

test('image columns name the key only when a write needs it', () => {
  assert.deepEqual(noteImageColumns({ imageKey: KEY }, 'insert'), { image_data_url: null, image_key: KEY });
  assert.deepEqual(noteImageColumns({ imageDataUrl: PNG }, 'update'), { image_data_url: PNG });
  assert.deepEqual(noteImageColumns({}, 'insert'), { image_data_url: null });
  assert.deepEqual(noteImageColumns({}, 'update'), { image_data_url: null, image_key: null });
});

function transport(answer: (path: string, init?: RequestInit) => Response) {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  const api: ApiTransport = {
    request: async (path, init) => {
      calls.push({ path, init });
      return answer(path, init);
    },
  };
  return { api, calls };
}

test('saving moves a data URL to the private bucket and keeps only the key', async () => {
  const { api, calls } = transport(() => Response.json({ key: KEY, url: 'https://signed.example/x' }));
  const moved = await offloadNoteImage(note({ imageDataUrl: PNG }), api);
  assert.deepEqual(moved, note({ imageKey: KEY }));
  assert.equal('imageDataUrl' in moved, false);
  assert.equal(calls[0].path, '/api/media/note');
  assert.equal(new Headers(calls[0].init?.headers).get('content-type'), 'image/png');
  assert.deepEqual([...(calls[0].init?.body as Uint8Array).slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
});

test('when the bucket is off, the upload fails or answers a foreign key, the note keeps its data URL', async () => {
  const legacy = note({ imageDataUrl: PNG });
  for (const answer of [
    () => new Response(null, { status: 404 }),
    () => Response.json({ error: 'falhou' }, { status: 502 }),
    () => Response.json({ key: KEY.replace(USER, OTHER), url: 'https://signed.example/x' }),
  ]) assert.equal(await offloadNoteImage(legacy, transport(answer).api), legacy);
  assert.equal(await offloadNoteImage(legacy, null), legacy);
  const offline: ApiTransport = { request: () => Promise.reject(new TypeError('Failed to fetch')) };
  assert.equal(await offloadNoteImage(legacy, offline), legacy);
});

test('data URLs decode to the exact bytes and refuse anything else', () => {
  assert.equal(noteImageBytes(PNG)?.type, 'image/png');
  assert.equal(noteImageBytes(PNG)?.bytes.length, 70);
  assert.equal(noteImageBytes(PNG.slice(0, -1)), null);
  assert.equal(noteImageBytes('data:image/svg+xml;base64,AAAA'), null);
  assert.equal(noteImageBytes('https://example.com/x.png'), null);
});

test('signed URLs are read in batches of at most 100 keys', async () => {
  const keys = Array.from({ length: 150 }, (_, index) => `notes/${USER}/${index.toString(16).padStart(64, '0')}.webp`);
  const { api, calls } = transport((_, init) => {
    const asked = (JSON.parse(String(init?.body)) as { keys: string[] }).keys;
    return Response.json({ urls: Object.fromEntries(asked.map((key) => [key, `https://signed/${key}`])), expiresAt: '2026-12-01T12:00:00.000Z' });
  });
  const urls = await readNoteImageUrls(api, keys);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map((call) => (JSON.parse(String(call.init?.body)) as { keys: string[] }).keys.length), [100, 50]);
  assert.equal(urls.get(keys[149]), `https://signed/${keys[149]}`);
  assert.equal((await readNoteImageUrls(api, [])).size, 0);
});
