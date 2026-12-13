import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9221);
const db = connect();
const { as, asRoot, attempt, call, failure, rows, step, notifications } = helpers(db, w);
type Meeting = { id: string; status: string; cycle_id: string | null; awaiting_next_cycle: boolean; label: string; title: string | null };
const inDays = (days: number) => new Date(Date.now() + days * 86400e3).toISOString();
const REPAIRED = 'ee5bfde3-e355-4988-984e-74a73bc8e0c7';
const repair = readFileSync(new URL('../../supabase/migrations/20261214040100_repair_chrono_trigger_meeting.sql', import.meta.url), 'utf8')
  .replace(/^\s*(BEGIN|COMMIT);/gm, '');

async function openNextCycle(game = w.GAMES[2]) {
  await as('A');
  return call<{ cycle_id: string }>("set_scoped_club_game($1, $2, 'next')", [w.CLUB, game]);
}
async function stored(id: string) {
  await asRoot();
  const [row] = await rows<{ cycle_id: string | null; awaiting_next_cycle: boolean; title: string | null; label: string }>(
    'SELECT cycle_id, awaiting_next_cycle, title, meeting_label(m) AS label FROM club_meetings m WHERE id = $1', [id]);
  return row;
}
async function readLabels(ids: string[]) {
  return rows<{ id: string; label: string }>('SELECT id, meeting_label(m) AS label FROM club_meetings m WHERE id = ANY($1::uuid[]) ORDER BY id', [ids]);
}

before(() => setup(db, w));
after(() => teardown(db));

step('create: the game choice binds to the current cycle, waits for the next one, or stays without a game', async () => {
  await as('B');
  const legacy = await call<Meeting>('create_club_meeting($1)', [w.CLUB]);
  const current = await call<Meeting>("create_club_meeting($1, meeting_game => 'current')", [w.CLUB]);
  const next = await call<Meeting>("create_club_meeting($1, meeting_game => 'next')", [w.CLUB]);
  const none = await call<Meeting>("create_club_meeting($1, meeting_game => 'none')", [w.CLUB]);
  assert.deepEqual([legacy.cycle_id, legacy.awaiting_next_cycle, legacy.label], [w.CYCLE, false, 'Encontro de Jogo fase 2 0']);
  assert.deepEqual([current.cycle_id, current.awaiting_next_cycle, current.label], [w.CYCLE, false, 'Encontro de Jogo fase 2 0']);
  assert.deepEqual([next.cycle_id, next.awaiting_next_cycle, next.label], [null, true, 'Encontro do próximo jogo']);
  assert.deepEqual([none.cycle_id, none.awaiting_next_cycle, none.label], [null, false, 'Encontro do clube']);
  assert.equal(await failure("create_club_meeting($1, meeting_game => 'later')", [w.CLUB]), 'meeting_invalid');
  await asRoot();
  const { error } = await attempt('UPDATE club_meetings SET awaiting_next_cycle = true WHERE id = $1', [current.id]);
  assert.match(error?.message || '', /club_meetings_awaiting_next_cycle_check/);
});

step('a waiting meeting is bound when the next cycle opens, in the same transaction, with one notice per meeting', async () => {
  await as('B');
  const planning = await call<Meeting>("create_club_meeting($1, meeting_game => 'next')", [w.CLUB]);
  const scheduled = await call<Meeting>("create_club_meeting($1, 'Noite', 'in_person', NULL, $2, meeting_game => 'next')", [w.CLUB, inDays(30)]);
  const cancelled = await call<Meeting>("create_club_meeting($1, meeting_game => 'next')", [w.CLUB]);
  await db.query("SELECT cancel_club_meeting($1, 'mudou')", [cancelled.id]);
  await as('C');
  const proposed = await call<Meeting>("create_club_meeting($1, meeting_game => 'next')", [w.CLUB]);
  const unrelated = await call<Meeting>('create_club_meeting($1)', [w.CLUB]);
  assert.equal(proposed.status, 'proposed');

  const started = await openNextCycle();
  const bound = await stored(planning.id);
  assert.deepEqual(bound, { cycle_id: started.cycle_id, awaiting_next_cycle: false, title: null, label: 'Encontro de Jogo fase 2 2' });
  assert.equal((await stored(scheduled.id)).label, 'Noite');
  assert.equal((await stored(scheduled.id)).cycle_id, started.cycle_id);
  assert.equal((await stored(proposed.id)).cycle_id, started.cycle_id);
  assert.deepEqual(await stored(cancelled.id), { cycle_id: null, awaiting_next_cycle: true, title: null, label: 'Encontro do próximo jogo' });
  assert.equal((await stored(unrelated.id)).cycle_id, w.CYCLE);

  const gameNotices = async (key: 'A' | 'B' | 'C' | 'D') =>
    (await notifications(key, 'meeting_changed')).filter(n => JSON.stringify(n.payload.changed) === '["game"]');
  const forD = await gameNotices('D');
  assert.deepEqual(forD.map(n => n.payload.meeting_id).sort(), [planning.id, scheduled.id].sort());
  assert.equal(forD.find(n => n.payload.meeting_id === planning.id)?.payload.title, 'Encontro de Jogo fase 2 2');
  assert.equal(forD.find(n => n.payload.meeting_id === planning.id)?.push, 'user_pending');
  assert.deepEqual((await gameNotices('B')).map(n => n.payload.meeting_id).sort(), [planning.id, scheduled.id, proposed.id].sort());
  assert.equal((await gameNotices('A')).length, 0, 'the admin who opened the cycle is the actor');
  await asRoot();
  const [push] = await rows<{ payload: { title: string; body: string } }>(
    "SELECT o.payload FROM notification_outbox o JOIN user_notifications n ON n.id = o.notification_id WHERE n.user_id = $1 AND n.kind = 'meeting_changed' AND n.payload->>'meeting_id' = $2",
    [w.U.D, planning.id]);
  assert.match(push.payload.title, /^Encontro confirmado · /);
  assert.equal(push.payload.body, 'Encontro de Jogo fase 2 2 confirmado.');
});

step('undoing the new cycle puts its open meetings back to waiting', async () => {
  await as('B');
  const meeting = await call<Meeting>("create_club_meeting($1, meeting_game => 'next')", [w.CLUB]);
  const started = await openNextCycle();
  assert.equal((await stored(meeting.id)).cycle_id, started.cycle_id);
  await as('A');
  const [change] = await rows<{ id: string }>('SELECT id FROM club_cycle_changes WHERE club_id = $1 ORDER BY created_at DESC LIMIT 1', [w.CLUB]);
  await db.query('SELECT scoped_cycle_undo($1)', [change.id]);
  assert.deepEqual(await stored(meeting.id), { cycle_id: null, awaiting_next_cycle: true, title: null, label: 'Encontro do próximo jogo' });
});

step('edit: the game choice moves a meeting between current, next and none', async () => {
  await as('B');
  const meeting = await call<Meeting>('create_club_meeting($1)', [w.CLUB]);
  const next = await call<Meeting>(`update_club_meeting($1, '{"game":"next"}')`, [meeting.id]);
  assert.deepEqual([next.cycle_id, next.awaiting_next_cycle, next.label], [null, true, 'Encontro do próximo jogo']);
  const none = await call<Meeting>(`update_club_meeting($1, '{"game":"none"}')`, [meeting.id]);
  assert.deepEqual([none.cycle_id, none.awaiting_next_cycle, none.label], [null, false, 'Encontro do clube']);
  const current = await call<Meeting>(`update_club_meeting($1, '{"game":"current"}')`, [meeting.id]);
  assert.deepEqual([current.cycle_id, current.awaiting_next_cycle, current.label], [w.CYCLE, false, 'Encontro de Jogo fase 2 0']);
  assert.equal(await failure(`update_club_meeting($1, '{"game":"other"}')`, [meeting.id]), 'meeting_invalid');
  await as('D');
  assert.equal(await failure(`update_club_meeting($1, '{"game":"next"}')`, [meeting.id]), 'Action not permitted');
});

step('notification read path: the current label replaces the snapshot; outsiders and deleted meetings fall back to it', async () => {
  await as('B');
  const meeting = await call<Meeting>("create_club_meeting($1, 'Noite', 'in_person', NULL, $2, meeting_game => 'next')", [w.CLUB, inDays(30)]);
  await db.query(`SELECT update_club_meeting($1, '{"title":null}')`, [meeting.id]);
  const [snapshot] = await notifications('D', 'meeting_scheduled');
  assert.equal(snapshot.payload.title, 'Noite');
  await openNextCycle();
  await as('D');
  assert.deepEqual(await readLabels([String(snapshot.payload.meeting_id)]), [{ id: meeting.id, label: 'Encontro de Jogo fase 2 2' }]);
  await as('H');
  assert.deepEqual(await readLabels([meeting.id]), []);
  await asRoot();
  await db.query('DELETE FROM club_meetings WHERE id = $1', [meeting.id]);
  await as('D');
  assert.deepEqual(await readLabels([meeting.id]), []);
  assert.equal((await notifications('D', 'meeting_scheduled'))[0].payload.title, 'Noite');
});

step('repair: rebinds the one meeting from the 2026-11 cycle to the active 2026-12 cycle and keeps its title; a no-op otherwise', async () => {
  await asRoot();
  await db.query(`INSERT INTO club_meetings (id, club_id, cycle_id, title, status) VALUES ($1, $2, $3, 'Encontro de Chrono Trigger', 'planning')`,
    [REPAIRED, w.CLUB, w.OLD_CYCLE]);
  await db.query(repair);
  assert.equal((await stored(REPAIRED)).cycle_id, w.OLD_CYCLE, 'not on the 2026-11 cycle: untouched');

  await db.query('UPDATE club_meetings SET cycle_id = $2 WHERE id = $1', [REPAIRED, w.CYCLE]);
  await db.query(repair);
  assert.equal((await stored(REPAIRED)).cycle_id, w.CYCLE, 'no active 2026-12 cycle yet: untouched');

  const started = await openNextCycle();
  await asRoot();
  await db.query('UPDATE club_meetings SET cycle_id = $2 WHERE id = $1', [REPAIRED, w.CYCLE]);
  await db.query(repair);
  assert.deepEqual(await stored(REPAIRED), { cycle_id: started.cycle_id, awaiting_next_cycle: false, title: 'Encontro de Chrono Trigger', label: 'Encontro de Chrono Trigger' });

  await db.query('UPDATE club_meetings SET club_id = $2, cycle_id = $3 WHERE id = $1', [REPAIRED, w.OTHER_CLUB, w.OTHER_CYCLE]);
  await db.query(repair);
  assert.equal((await stored(REPAIRED)).cycle_id, w.OTHER_CYCLE, 'another club without a 2026-12 cycle: untouched');
});
