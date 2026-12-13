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
  readScopedCycles,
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

test('club cycles read newest first through the club-scoped database', async () => {
  const cycles = [{ month: '2026-12', status: 'active' }];
  const { database, calls } = recordingDatabase({ data: cycles, error: null });
  assert.deepEqual(await readScopedCycles(database), cycles);
  assert.deepEqual(calls, [['from', 'club_cycles'], ['select', CYCLE_SELECT], ['order', 'month', { ascending: false }]]);
  assert.deepEqual(await readScopedCycles(recordingDatabase({ data: null, error: null }).database), []);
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
    () => readScopedCycles(database),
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
