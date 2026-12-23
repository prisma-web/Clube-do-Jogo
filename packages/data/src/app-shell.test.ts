import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CYCLE_SELECT,
  PUBLIC_PROFILE_COLUMNS,
  deleteNoteVersion,
  patchAccountProfile,
  previewCycleUndo,
  readAccountProfile,
  readActiveCycleSummary,
  readActiveMembershipRows,
  readClubCycles,
  readCycleArt,
  readCyclesFrom,
  redoCycleChange,
  setScopedClubGame,
  undoCycleChange,
  type DatabasePort,
} from './index';

type Result = { data: unknown; error: unknown };

function recordingDatabase(result: Result) {
  const calls: unknown[][] = [];
  const query = {
    select: (...args: unknown[]) => (calls.push(['select', ...args]), query),
    update: (...args: unknown[]) => (calls.push(['update', ...args]), query),
    delete: () => (calls.push(['delete']), query),
    eq: (...args: unknown[]) => (calls.push(['eq', ...args]), query),
    order: (...args: unknown[]) => (calls.push(['order', ...args]), query),
    abortSignal: () => query,
    maybeSingle: () => (calls.push(['maybeSingle']), query),
    then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
  };
  const database = {
    from: (table: string) => (calls.push(['from', table]), query),
    rpc: (name: string, args: unknown) => (calls.push(['rpc', name, args]), Promise.resolve(result)),
  } as unknown as DatabasePort;
  return { database, calls };
}

const serverError = { code: 'P0001', message: 'only latest change can be undone', details: null, hint: null };

function cycleDatabase(rows: Record<string, unknown>[], art: Record<string, unknown>[]) {
  const reads: { select: string; filters: unknown[][] }[] = [];
  const database = {
    from(table: string) {
      assert.equal(table, 'club_cycles');
      const read = { select: '', filters: [] as unknown[][] };
      reads.push(read);
      const query = {
        select: (columns: string) => ((read.select = columns), query),
        eq: (...args: unknown[]) => (read.filters.push(['eq', ...args]), query),
        order: (...args: unknown[]) => (read.filters.push(['order', ...args]), query),
        abortSignal: () => query,
        then: (resolve: (value: Result) => unknown) => Promise.resolve({ data: read.select.includes('description') ? art : rows, error: null }).then(resolve),
      };
      return query;
    },
  } as unknown as DatabasePort;
  return { database, reads };
}

test('every cycle comes light and only the active one brings its synopsis and screenshots', async () => {
  const { database, reads } = cycleDatabase(
    [
      { id: 'c2', month: '2026-12', status: 'active', game_id: 'g2', game: { id: 'g2', title: 'Celeste' } },
      { id: 'c1', month: '2026-11', status: 'closed', game_id: 'g1', game: { id: 'g1', title: 'Hades' } },
    ],
    [{ id: 'c2', game_id: 'g2', game: { description: 'Suba a montanha.', screenshot_urls: ['a.webp'] } }],
  );
  const cycles = await readClubCycles(database, 'club');
  assert.deepEqual(cycles.map((cycle) => cycle.month), ['2026-12', '2026-11']);
  assert.deepEqual(cycles[0].game, { id: 'g2', title: 'Celeste', description: 'Suba a montanha.', screenshot_urls: ['a.webp'] });
  assert.deepEqual(cycles[1].game, { id: 'g1', title: 'Hades' });
  const list = reads.find((read) => !read.select.includes('description'))!;
  for (const heavy of ['description', 'screenshot_urls', 'trailer_url', 'genres']) assert.ok(!list.select.includes(heavy), heavy);
  assert.deepEqual(list.filters, [['eq', 'club_id', 'club'], ['order', 'month', { ascending: false }]]);
  assert.deepEqual(reads.find((read) => read !== list)!.filters, [['eq', 'club_id', 'club'], ['eq', 'status', 'active']]);
});

test('art read for a game the list no longer shows is left out', async () => {
  const { database } = cycleDatabase(
    [{ id: 'c2', month: '2026-12', status: 'active', game_id: 'g3', game: { id: 'g3', title: 'Tunic' } }],
    [{ id: 'c2', game_id: 'g2', game: { description: 'Suba a montanha.', screenshot_urls: ['a.webp'] } }],
  );
  assert.deepEqual((await readClubCycles(database, 'club'))[0].game, { id: 'g3', title: 'Tunic' });
});

function unreliableArtDatabase(art: (signal?: AbortSignal) => Promise<Result>) {
  const rows = [{ id: 'c2', month: '2026-12', status: 'active', game_id: 'g2', game: { id: 'g2', title: 'Celeste' } }];
  return {
    from() {
      let light = true;
      let signal: AbortSignal | undefined;
      const query = {
        select: (columns: string) => ((light = !columns.includes('description')), query),
        eq: () => query,
        order: () => query,
        abortSignal: (value: AbortSignal) => ((signal = value), query),
        then: (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) =>
          (light ? Promise.resolve({ data: rows, error: null }) : art(signal)).then(resolve, reject),
      };
      return query;
    },
  } as unknown as DatabasePort;
}

const lightCycle = { id: 'g2', title: 'Celeste' };

test('cycles still come when the art of the active one fails', async () => {
  const cycles = await readClubCycles(unreliableArtDatabase(async () => ({ data: null, error: serverError })), 'club');
  assert.deepEqual(cycles[0].game, lightCycle);
});

test('cycles stop waiting for art that never answers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let aborted = false;
  const database = unreliableArtDatabase(
    signal => new Promise(resolve => signal?.addEventListener('abort', () => ((aborted = true), resolve({ data: null, error: { message: 'AbortError' } })))),
  );
  let cycles: Awaited<ReturnType<typeof readClubCycles>> | undefined;
  void readClubCycles(database, 'club').then(value => (cycles = value));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(cycles, undefined);
  t.mock.timers.tick(2_000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(aborted, true);
  assert.deepEqual(cycles?.[0].game, lightCycle);
});

test('the art of one month is read by that month', async () => {
  const { database, reads } = cycleDatabase([], [{ id: 'c1', game_id: 'g1', game: { description: 'Fuja.', screenshot_urls: [] } }]);
  assert.deepEqual(await readCycleArt(database, 'club', '2026-11'), { description: 'Fuja.', screenshot_urls: [] });
  assert.deepEqual(reads[0].filters, [['eq', 'club_id', 'club'], ['eq', 'month', '2026-11']]);
  assert.equal(await readCycleArt(cycleDatabase([], []).database, 'club', '2026-11'), null);
});

test('a closing reads its own month and the one after it, never the whole club', async () => {
  const calls: unknown[][] = [];
  const query: Record<string, unknown> = { then: (resolve: (value: Result) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve) };
  for (const name of ['select', 'eq', 'gte', 'order', 'limit']) query[name] = (...args: unknown[]) => (calls.push([name, ...args]), query);
  await readCyclesFrom({ from: () => query } as unknown as DatabasePort, 'club', '2026-08');
  assert.deepEqual(calls, [['select', CYCLE_SELECT], ['eq', 'club_id', 'club'], ['gte', 'month', '2026-08'], ['order', 'month', { ascending: true }], ['limit', 2]]);
});

test('the active cycle summary asks for the one active cycle and its game title', async () => {
  const active = { month: '2026-12', game_id: 'g1', game: { title: 'Celeste' } };
  const { database, calls } = recordingDatabase({ data: active, error: null });
  assert.deepEqual(await readActiveCycleSummary(database), active);
  assert.deepEqual(calls, [['from', 'club_cycles'], ['select', 'month, game_id, game:games(title)'], ['eq', 'status', 'active'], ['maybeSingle']]);
  assert.equal(await readActiveCycleSummary(recordingDatabase({ data: null, error: null }).database), null);
});

test('cycle decisions call their RPCs and read the event ids back', async () => {
  const set = recordingDatabase({ data: { undo_event_id: 'e1' }, error: null });
  assert.deepEqual(await setScopedClubGame(set.database, { clubId: 'c1', gameId: 'g1', mode: 'next' }), { undoEventId: 'e1' });
  assert.deepEqual(set.calls, [['rpc', 'set_scoped_club_game', { target_club: 'c1', selected_game_id: 'g1', mode: 'next' }]]);

  const preview = { event_id: 'e1', cycle_month: '2026-12', action: 'created', comments: 0, reactions: 0, votes: 2, ranking_rows: 0, progress_snapshots: 0, note_snapshots: 0, reward_grants: 0 };
  const previewed = recordingDatabase({ data: preview, error: null });
  assert.deepEqual(await previewCycleUndo(previewed.database, 'e1'), preview);
  assert.deepEqual(previewed.calls, [['rpc', 'scoped_cycle_undo_preview', { change_event_id: 'e1' }]]);

  const undone = recordingDatabase({ data: { redo_event_id: 'e2', previous_undo_event_id: 'e0', redo_expires_at: '2026-12-13T12:05:00Z' }, error: null });
  assert.deepEqual(await undoCycleChange(undone.database, 'e1', true), { redoEventId: 'e2', previousUndoEventId: 'e0', redoExpiresAt: '2026-12-13T12:05:00Z' });
  assert.deepEqual(undone.calls, [['rpc', 'scoped_cycle_undo', { change_event_id: 'e1', force_delete: true }]]);
  const undoneDefault = recordingDatabase({ data: null, error: null });
  assert.deepEqual(await undoCycleChange(undoneDefault.database, 'e1'), { redoEventId: undefined, previousUndoEventId: undefined, redoExpiresAt: undefined });
  assert.deepEqual(undoneDefault.calls, [['rpc', 'scoped_cycle_undo', { change_event_id: 'e1', force_delete: false }]]);

  const redone = recordingDatabase({ data: { undo_event_id: 'e3' }, error: null });
  assert.deepEqual(await redoCycleChange(redone.database, 'e2'), { undoEventId: 'e3' });
  assert.deepEqual(redone.calls, [['rpc', 'scoped_cycle_redo', { change_event_id: 'e2' }]]);
});

test('server errors reach the caller untouched so the club messages still apply', async () => {
  const { database } = recordingDatabase({ data: null, error: serverError });
  for (const run of [
    () => readClubCycles(database, 'c1'),
    () => readActiveCycleSummary(database),
    () => setScopedClubGame(database, { clubId: 'c1', gameId: 'g1', mode: 'current' }),
    () => previewCycleUndo(database, 'e1'),
    () => undoCycleChange(database, 'e1'),
    () => redoCycleChange(database, 'e1'),
    () => readAccountProfile(database, 'ana'),
    () => patchAccountProfile(database, 'ana', { name: 'Ana' }),
    () => readActiveMembershipRows(database, 'ana'),
    () => deleteNoteVersion(database, { noteId: 'n1', userId: 'ana', gameId: 'g1', expectedUpdatedAt: '2026-12-01T00:00:00Z' }),
  ]) {
    await assert.rejects(run(), (error: unknown) => error === serverError);
  }
});

test('the account profile reads public columns and patches only the given fields', async () => {
  const profile = { id: 'ana', name: 'Ana' };
  const read = recordingDatabase({ data: profile, error: null });
  assert.deepEqual(await readAccountProfile(read.database, 'ana'), profile);
  assert.deepEqual(read.calls, [['from', 'profiles'], ['select', PUBLIC_PROFILE_COLUMNS], ['eq', 'id', 'ana'], ['maybeSingle']]);
  assert.equal(await readAccountProfile(recordingDatabase({ data: null, error: null }).database, 'ana'), null);

  const patched = recordingDatabase({ data: null, error: null });
  await patchAccountProfile(patched.database, 'ana', { bio: 'Jogo de tudo' });
  assert.deepEqual(patched.calls, [['from', 'profiles'], ['update', { bio: 'Jogo de tudo' }], ['eq', 'id', 'ana']]);
});

test('active memberships come with their club and its settings', async () => {
  const rows = [{ role: 'owner', clubs: { id: 'c1', name: 'Clube', slug: 'clube', club_settings: { timezone: 'America/Sao_Paulo', art: 2, picture_updated_at: null } } }];
  const { database, calls } = recordingDatabase({ data: rows, error: null });
  assert.deepEqual(await readActiveMembershipRows(database, 'ana'), rows);
  assert.deepEqual(calls, [
    ['from', 'club_memberships'],
    ['select', 'role,clubs(id,name,slug,club_settings(timezone,art,picture_updated_at))'],
    ['eq', 'user_id', 'ana'],
    ['eq', 'status', 'active'],
  ]);
  assert.deepEqual(await readActiveMembershipRows(recordingDatabase({ data: null, error: null }).database, 'ana'), []);
});

test('a note is deleted only at the version this device saw', async () => {
  const input = { noteId: 'n1', userId: 'ana', gameId: 'g1', expectedUpdatedAt: '2026-12-01T00:00:00Z' };
  const deleted = recordingDatabase({ data: [{ id: 'n1' }], error: null });
  assert.equal(await deleteNoteVersion(deleted.database, input), true);
  assert.deepEqual(deleted.calls, [
    ['from', 'game_notes'],
    ['delete'],
    ['eq', 'id', 'n1'],
    ['eq', 'user_id', 'ana'],
    ['eq', 'game_id', 'g1'],
    ['eq', 'updated_at', '2026-12-01T00:00:00Z'],
    ['select', 'id'],
  ]);
  assert.equal(await deleteNoteVersion(recordingDatabase({ data: [], error: null }).database, input), false);
  assert.equal(await deleteNoteVersion(recordingDatabase({ data: null, error: null }).database, input), false);
});
