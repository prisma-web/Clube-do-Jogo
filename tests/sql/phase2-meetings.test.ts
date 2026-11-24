// Phase 2 meetings (supabase/migrations/20261127030000_phase2_meetings.sql): RLS, proposal and
// decision flow, RSVP, the reminder schedule and claim_due_meeting_reminders.
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/phase2-meetings.test.ts
import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9202);
const db = connect();
const { as, asService, asRoot, attempt, call, failure, rows, resetLimits, step, notifications } = helpers(db, w);
type Meeting = { id: string; status: string; starts_at: string | null; location_name: string | null; location_url: string | null; label: string; changed_at: string | null; decided_by: string | null };
const inDays = (days: number, hours = 0) => new Date(Date.now() + days * 86400e3 + hours * 3600e3).toISOString();
const reminders = async (meeting: string) => {
  await asRoot();
  const list = await rows<{ user_id: string; kind: string }>('SELECT user_id, kind FROM meeting_reminders WHERE meeting_id = $1 AND claimed_at IS NULL', [meeting]);
  const byUser: Record<string, string[]> = {};
  for (const [key, uid] of Object.entries(w.U)) {
    const kinds = list.filter(r => r.user_id === uid).map(r => r.kind).sort();
    if (kinds.length) byUser[key] = kinds;
  }
  return byUser;
};
/** A scheduled meeting created by the owner, `days` from now. */
async function scheduled(days = 10) {
  await as('A');
  return call<Meeting>('create_club_meeting($1, $2, $3, NULL, $4, $5)', [w.CLUB, 'Noite de jogo', 'in_person', inDays(days), 'Casa da Ana']);
}
const kinds = async (key: UserKey) => (await notifications(key)).map(n => n.kind);

before(() => setup(db, w));
after(() => teardown(db));

step('RLS: only active members read meetings; outsiders, banned and former members get nothing', async () => {
  const meeting = await scheduled();
  await as('C');
  await db.query("SELECT set_meeting_rsvp($1, 'going', 'Levo o bolo')", [meeting.id]);
  for (const table of ['club_meetings', 'club_meeting_rsvps']) {
    await as('D');
    assert.equal((await rows(`SELECT 1 FROM ${table} WHERE club_id = $1`, [w.CLUB])).length, 1, `${table} for a member`);
    for (const outsider of ['E', 'F', 'G', 'H'] as const) {
      await as(outsider);
      assert.equal((await rows(`SELECT 1 FROM ${table} WHERE club_id = $1`, [w.CLUB])).length, 0, `${table} for ${outsider}`);
    }
    await as(null);
    assert.match((await attempt(`SELECT 1 FROM ${table}`)).error?.message || '', /permission denied/);
  }
  await as('D');
  assert.match((await attempt("INSERT INTO club_meetings(club_id, status) VALUES ($1, 'scheduled')", [w.CLUB])).error?.message || '', /permission denied/);
  assert.match((await attempt("UPDATE club_meeting_rsvps SET status = 'not_going'")).error?.message || '', /permission denied/);
  assert.match((await attempt('SELECT 1 FROM meeting_reminders')).error?.message || '', /permission denied/);
  for (const outsider of ['E', 'F', 'G', 'H'] as const) {
    await as(outsider);
    assert.equal(await failure('create_club_meeting($1)', [w.CLUB]), 'Membership required', outsider);
    assert.equal(await failure("set_meeting_rsvp($1, 'going')", [meeting.id]), 'Membership required', outsider);
    assert.equal(await call('club_meeting_detail($1)', [meeting.id]), null, outsider);
    assert.deepEqual(await call('club_meetings_overview($1, true)', [w.CLUB]), [], outsider);
  }
  await as(null);
  assert.match((await failure('create_club_meeting($1)', [w.CLUB])) || '', /permission denied/);
});

step('admin creates a planning meeting: default label, cycle bound, everyone else notified', async () => {
  await as('B');
  const meeting = await call<Meeting & { cycle_id: string }>('create_club_meeting($1)', [w.CLUB]);
  assert.equal(meeting.status, 'planning');
  assert.equal(meeting.cycle_id, w.CYCLE);
  assert.equal(meeting.label, 'Encontro de Jogo fase 2 0');
  assert.deepEqual(await kinds('B'), [], 'never the actor');
  for (const member of ['A', 'C', 'D'] as const) {
    const [notice] = await notifications(member);
    assert.equal(notice.kind, 'meeting_created');
    assert.equal(notice.actor_id, w.U.B);
    assert.match(notice.href, new RegExp(`^/c/fase2-9202/encontros/${meeting.id}$`));
    assert.equal(notice.push, 'user_pending');
  }
  assert.deepEqual(await kinds('E'), [], 'banned people are not notified');
  await as('B');
  assert.equal(await failure("create_club_meeting($1, NULL, 'hybrid')", [w.CLUB]), 'meeting_invalid');
  assert.equal(await failure('create_club_meeting($1, NULL, $2, NULL, $3)', [w.CLUB, 'online', inDays(-1)]), 'meeting_time_past');
  assert.match((await attempt('SELECT create_club_meeting($1, $2)', [w.CLUB, 'x'.repeat(121)])).error?.constraint || '', /club_meetings_title_limit/);
});

step('member proposal: admins are asked, an admin approves, then the club is told', async () => {
  await as('C');
  const proposal = await call<Meeting>('create_club_meeting($1, $2, $3, $4, $5, $6)', [w.CLUB, 'Churrasco', 'in_person', 'Cada um leva algo', inDays(12), 'Parque']);
  assert.equal(proposal.status, 'proposed');
  assert.equal(proposal.starts_at, null, 'a member cannot set the date directly');
  await asRoot();
  const seeded = await rows('SELECT o.kind, (SELECT count(*)::int FROM club_meeting_option_votes v WHERE v.option_id = o.id) AS votes FROM club_meeting_options o WHERE o.meeting_id = $1 ORDER BY o.kind', [proposal.id]);
  assert.deepEqual(seeded, [{ kind: 'place', votes: 1 }, { kind: 'time', votes: 1 }], 'the given date and place became suggestions');
  assert.deepEqual([await kinds('A'), await kinds('B'), await kinds('D')], [['meeting_proposed'], ['meeting_proposed'], []]);
  await as('D');
  assert.equal(await failure('approve_club_meeting($1)', [proposal.id]), 'Action not permitted');
  assert.equal(await failure('update_club_meeting($1, $2)', [proposal.id, { title: 'Meu' }]), 'Action not permitted');
  await as('C');
  assert.equal((await call<Meeting & { title: string }>('update_club_meeting($1, $2)', [proposal.id, { title: 'Churrasco do clube' }])).title, 'Churrasco do clube');
  assert.equal(await failure('update_club_meeting($1, $2)', [proposal.id, { location_name: 'Praia' }]), 'Action not permitted');
  await as('B');
  assert.equal((await call<Meeting>('approve_club_meeting($1)', [proposal.id])).status, 'planning');
  assert.equal(await failure('approve_club_meeting($1)', [proposal.id]), 'meeting_invalid_state');
  assert.deepEqual(await kinds('D'), ['meeting_created']);
  assert.deepEqual(await kinds('C'), ['meeting_created'], 'the proposer learns it was approved');
  // The proposer may withdraw only while it is pending.
  await as('C');
  assert.equal(await failure('cancel_club_meeting($1)', [proposal.id]), 'Action not permitted');
});

step('suggestions and "posso": members add options and vote while planning', async () => {
  await as('A');
  const meeting = await call<Meeting>('create_club_meeting($1)', [w.CLUB]);
  const when = inDays(8);
  await as('C');
  const time = await call<{ id: string; kind: string }>("add_meeting_option($1, 'time', $2)", [meeting.id, when]);
  const same = await call<{ id: string }>("add_meeting_option($1, 'time', $2)", [meeting.id, when]);
  assert.equal(same.id, time.id, 'the same date is one option');
  const place = await call<{ id: string }>("add_meeting_option($1, 'place', NULL, $2, $3)", [meeting.id, 'Bar do Zé', 'https://maps.example/bar']);
  assert.equal(await failure("add_meeting_option($1, 'time', $2)", [meeting.id, inDays(-2)]), 'meeting_time_past');
  assert.equal(await failure("add_meeting_option($1, 'place')", [meeting.id]), 'meeting_invalid');
  assert.equal(await failure("add_meeting_option($1, 'food', $2)", [meeting.id, when]), 'meeting_invalid');
  assert.match((await attempt("SELECT add_meeting_option($1, 'place', NULL, 'Bar', 'javascript:alert(1)')", [meeting.id])).error?.constraint || '', /club_meeting_options_location_url_valid/);
  await as('D');
  assert.equal(await call('set_meeting_option_vote($1)', [time.id]), true);
  assert.equal(await call('set_meeting_option_vote($1)', [time.id]), true, 'idempotent');
  assert.equal(await call('set_meeting_option_vote($1, true)', [place.id]), true);
  assert.equal(await call('set_meeting_option_vote($1, false)', [place.id]), false);
  assert.equal(await failure('remove_meeting_option($1)', [place.id]), 'Action not permitted', 'only the suggester or an admin removes');
  const detail = await call<Record<string, any>>('club_meeting_detail($1)', [meeting.id]);
  assert.deepEqual(detail.options.map((o: any) => [o.kind, o.votes, o.mine]), [['time', 2, true], ['place', 1, false]]);
  assert.deepEqual(detail.options[0].voter_ids, [w.U.C, w.U.D]);
  assert.equal(detail.my_role, 'member');
  assert.equal(detail.members.length, 4);
  assert.equal(await failure("set_meeting_rsvp($1, 'going')", [meeting.id]), 'meeting_not_scheduled');
  await as('F');
  assert.equal(await failure('set_meeting_option_vote($1)', [time.id]), 'Membership required');
  await as('B');
  assert.equal(await failure('remove_meeting_option($1)', [place.id]), null);
  // 20 suggestions of one kind at most.
  await as('C');
  await resetLimits();
  for (let n = 1; n < 20; n++) await db.query("SELECT add_meeting_option($1, 'time', $2)", [meeting.id, inDays(20 + n)]);
  assert.equal(await failure("add_meeting_option($1, 'time', $2)", [meeting.id, inDays(60)]), 'meeting_option_limit');
});

step('decision: the admin picks suggestions or types the date; the meeting becomes scheduled', async () => {
  await as('A');
  const meeting = await call<Meeting>('create_club_meeting($1)', [w.CLUB]);
  await as('C');
  const when = inDays(9);
  const time = await call<{ id: string }>("add_meeting_option($1, 'time', $2)", [meeting.id, when]);
  const place = await call<{ id: string }>("add_meeting_option($1, 'place', NULL, $2, $3)", [meeting.id, 'Bar do Zé', 'https://maps.example/bar']);
  assert.equal(await failure('decide_club_meeting($1, $2)', [meeting.id, time.id]), 'Action not permitted');
  await as('B');
  assert.equal(await failure('decide_club_meeting($1)', [meeting.id]), 'meeting_time_required');
  assert.equal(await failure('decide_club_meeting($1, $2)', [meeting.id, place.id]), 'meeting_invalid', 'a place is not a date');
  assert.equal(await failure('decide_club_meeting($1, NULL, NULL, $2)', [meeting.id, inDays(-1)]), 'meeting_time_past');
  const decided = await call<Meeting>('decide_club_meeting($1, $2, $3)', [meeting.id, time.id, place.id]);
  assert.equal(decided.status, 'scheduled');
  assert.equal(Date.parse(decided.starts_at!), Date.parse(when));
  assert.deepEqual([decided.location_name, decided.location_url, decided.decided_by], ['Bar do Zé', 'https://maps.example/bar', w.U.B]);
  assert.equal(await failure('decide_club_meeting($1, $2)', [meeting.id, time.id]), 'meeting_invalid_state', 'a second decision is an edit');
  assert.equal(await failure("add_meeting_option($1, 'time', $2)", [meeting.id, inDays(11)]), 'meeting_invalid_state');
  for (const member of ['A', 'C', 'D'] as const) assert.equal((await kinds(member)).includes('meeting_scheduled'), true, member);
  assert.equal((await kinds('B')).includes('meeting_scheduled'), false, 'never the actor');
  const audit = await rows("SELECT action FROM club_audit_events WHERE club_id = $1 AND action LIKE 'meeting.%' ORDER BY created_at, action", [w.CLUB]);
  assert.deepEqual(audit.map(a => a.action).sort(), ['meeting.create', 'meeting.decide']);
  // Typed directly, on another meeting.
  await as('A');
  const direct = await call<Meeting>('create_club_meeting($1)', [w.CLUB]);
  const typed = await call<Meeting>('decide_club_meeting($1, NULL, NULL, $2, $3)', [direct.id, inDays(4), 'Discord']);
  assert.deepEqual([typed.status, typed.location_name], ['scheduled', 'Discord']);
});

step('RSVP with reason: one answer per person, visible to the club, only on scheduled meetings', async () => {
  const meeting = await scheduled();
  await as('C');
  const going = await call<Record<string, any>>("set_meeting_rsvp($1, 'going')", [meeting.id]);
  assert.deepEqual([going.status, going.reason], ['going', null]);
  const maybe = await call<Record<string, any>>("set_meeting_rsvp($1, 'maybe', $2)", [meeting.id, '  Depende do trabalho  ']);
  assert.deepEqual([maybe.status, maybe.reason], ['maybe', 'Depende do trabalho']);
  assert.equal(await failure("set_meeting_rsvp($1, 'yes')", [meeting.id]), 'meeting_invalid');
  assert.match((await attempt("SELECT set_meeting_rsvp($1, 'not_going', $2)", [meeting.id, 'x'.repeat(281)])).error?.constraint || '', /club_meeting_rsvps_reason_limit/);
  await as('D');
  await db.query("SELECT set_meeting_rsvp($1, 'not_going', 'Viajando')", [meeting.id]);
  const detail = await call<Record<string, any>>('club_meeting_detail($1)', [meeting.id]);
  assert.deepEqual(detail.rsvps.map((r: any) => [r.user_id, r.status, r.reason]), [[w.U.C, 'maybe', 'Depende do trabalho'], [w.U.D, 'not_going', 'Viajando']]);
  assert.deepEqual(detail.counts, { going: 0, maybe: 1, not_going: 1, pending: 2, members: 4 });
  assert.deepEqual([detail.my_rsvp.status, detail.my_rsvp.reason], ['not_going', 'Viajando']);
  const [card] = await call<Array<Record<string, any>>>('club_meetings_overview($1)', [w.CLUB]);
  assert.deepEqual([card.id, card.my_rsvp, card.counts.maybe, card.label], [meeting.id, 'not_going', 1, 'Noite de jogo']);
  assert.equal(await call("set_meeting_rsvp($1, NULL)", [meeting.id]), null);
  assert.equal((await call<Record<string, any>>('club_meeting_detail($1)', [meeting.id])).my_rsvp, null);
});

step('reminder schedule follows the answer: none 7/3/1 days, maybe 2 days, going 3 hours', async () => {
  const meeting = await scheduled(10);
  assert.deepEqual(await reminders(meeting.id), Object.fromEntries(['A', 'B', 'C', 'D'].map(k => [k, ['rsvp_1d', 'rsvp_3d', 'rsvp_7d']])));
  await as('B');
  await db.query("SELECT set_meeting_rsvp($1, 'maybe')", [meeting.id]);
  await as('C');
  await db.query("SELECT set_meeting_rsvp($1, 'going')", [meeting.id]);
  await as('D');
  await db.query("SELECT set_meeting_rsvp($1, 'not_going', 'Viajando')", [meeting.id]);
  assert.deepEqual(await reminders(meeting.id), { A: ['rsvp_1d', 'rsvp_3d', 'rsvp_7d'], B: ['maybe_2d'], C: ['going_3h'] });
  await as('C');
  await db.query('SELECT set_meeting_rsvp($1, NULL)', [meeting.id]);
  assert.deepEqual((await reminders(meeting.id)).C, ['rsvp_1d', 'rsvp_3d', 'rsvp_7d'], 'clearing the answer brings the RSVP reminders back');
  // Moments already in the past are not scheduled: a meeting in 2.5 days has only the 1 day one.
  await as('A');
  await db.query('SELECT update_club_meeting($1, $2)', [meeting.id, { starts_at: inDays(2, 12) }]);
  assert.deepEqual(await reminders(meeting.id), { A: ['rsvp_1d'], B: ['maybe_2d'], C: ['rsvp_1d'] });
  // Someone who joins after the meeting was scheduled gets reminders; someone who leaves loses them.
  await asRoot();
  await db.query('INSERT INTO club_memberships(club_id, user_id) VALUES ($1, $2)', [w.CLUB, w.U.F]);
  await db.query("UPDATE club_memberships SET status = 'removed' WHERE club_id = $1 AND user_id = $2", [w.CLUB, w.U.C]);
  assert.deepEqual(await reminders(meeting.id), { A: ['rsvp_1d'], B: ['maybe_2d'], F: ['rsvp_1d'] });
});

step('claim_due_meeting_reminders: service role only, sends what is due once, with push', async () => {
  const meeting = await scheduled(10);
  await as('C');
  await db.query("SELECT set_meeting_rsvp($1, 'going')", [meeting.id]);
  await as('D');
  await db.query("SELECT set_meeting_rsvp($1, 'maybe')", [meeting.id]);
  assert.match((await failure('claim_due_meeting_reminders()')) || '', /permission denied/);
  await asService();
  assert.equal(await call('claim_due_meeting_reminders()'), 0, 'nothing is due yet');
  // Three days and an hour from now: the 7-day reminder of the two who did not answer.
  assert.equal(await call('claim_due_meeting_reminders($1)', [inDays(3, 1)]), 2);
  assert.equal(await call('claim_due_meeting_reminders($1)', [inDays(3, 1)]), 0, 'claimed once');
  for (const silent of ['A', 'B'] as const) {
    const [notice] = (await notifications(silent, 'meeting_rsvp_reminder'));
    assert.equal(notice.payload.reminder, 'rsvp_7d');
    assert.equal(notice.payload.meeting_id, meeting.id);
    assert.equal(notice.actor_id, null);
    assert.equal(notice.push, 'user_pending');
  }
  assert.equal((await notifications('C', 'meeting_rsvp_reminder')).length, 0);
  // Eight days and an hour: "maybe" (2 days before) for D, and for A/B the 3-day reminder.
  await asService();
  assert.equal(await call('claim_due_meeting_reminders($1)', [inDays(8, 1)]), 3);
  assert.deepEqual((await notifications('D', 'meeting_rsvp_reminder')).map(n => n.payload.reminder), ['maybe_2d']);
  assert.deepEqual((await notifications('A', 'meeting_rsvp_reminder')).map(n => n.payload.reminder).sort(), ['rsvp_3d', 'rsvp_7d']);
  // Two hours before: "going" gets the meeting reminder; A/B's 1-day reminder is due as well.
  await asService();
  assert.equal(await call('claim_due_meeting_reminders($1)', [inDays(10, -2)]), 3);
  assert.deepEqual((await notifications('C', 'meeting_reminder')).map(n => n.payload.reminder), ['going_3h']);
  // After the meeting started nothing else goes out.
  await asService();
  assert.equal(await call('claim_due_meeting_reminders($1)', [inDays(11)]), 0);
});

step('claim: a worker that was down sends only the latest reminder; stale answers and ex-members are skipped', async () => {
  const meeting = await scheduled(10);
  await as('D');
  await db.query("SELECT set_meeting_rsvp($1, 'going')", [meeting.id]);
  await asRoot();
  // D answered "going", then changes to "not going" without the trigger (simulating a race).
  await db.query('SET LOCAL session_replication_role = replica');
  await db.query("UPDATE club_meeting_rsvps SET status = 'not_going' WHERE meeting_id = $1 AND user_id = $2", [meeting.id, w.U.D]);
  await db.query("UPDATE club_memberships SET status = 'left' WHERE club_id = $1 AND user_id = $2", [w.CLUB, w.U.C]);
  await db.query('SET LOCAL session_replication_role = origin');
  await asService();
  assert.equal(await call('claim_due_meeting_reminders($1)', [inDays(9, 22)]), 2, 'A and B only, one each');
  assert.deepEqual((await notifications('A', 'meeting_rsvp_reminder')).map(n => n.payload.reminder), ['rsvp_1d']);
  assert.equal((await notifications('C', 'meeting_rsvp_reminder')).length, 0, 'left the club');
  assert.equal((await notifications('D', 'meeting_reminder')).length, 0, 'no longer going');
  await asRoot();
  assert.equal((await rows('SELECT 1 FROM meeting_reminders WHERE meeting_id = $1 AND claimed_at IS NULL', [meeting.id])).length, 0);
});

step('editing a scheduled meeting: date or place changes are announced, wording changes are not', async () => {
  const meeting = await scheduled(10);
  await as('B');
  const renamed = await call<Meeting>('update_club_meeting($1, $2)', [meeting.id, { title: 'Noite de tabuleiro', notes: 'Tragam dados' }]);
  assert.equal(renamed.changed_at, null);
  assert.equal((await kinds('C')).includes('meeting_changed'), false);
  const moved = await call<Meeting>('update_club_meeting($1, $2)', [meeting.id, { starts_at: inDays(12), location_name: 'Casa do Bruno' }]);
  assert.notEqual(moved.changed_at, null);
  assert.equal(moved.location_name, 'Casa do Bruno');
  const [notice] = await notifications('C', 'meeting_changed');
  assert.deepEqual(notice.payload.changed, ['time', 'place']);
  assert.equal(notice.payload.previous_location_name, 'Casa da Ana');
  assert.equal(await failure('update_club_meeting($1, $2)', [meeting.id, { starts_at: null }]), 'meeting_time_required');
  assert.equal(await failure('update_club_meeting($1, $2)', [meeting.id, { starts_at: inDays(-3) }]), 'meeting_time_past');
  assert.equal(await failure('update_club_meeting($1, $2)', [meeting.id, { status: 'done' }]), 'meeting_invalid');
  assert.equal(await failure('update_club_meeting($1, $2)', [meeting.id, { mode: 'hybrid' }]), 'meeting_invalid');
  await as('C');
  assert.equal(await failure('update_club_meeting($1, $2)', [meeting.id, { title: 'x' }]), 'Action not permitted');
  // A new date starts a new reminder round, even for reminders already sent.
  await asService();
  await db.query('SELECT claim_due_meeting_reminders($1)', [inDays(5, 1)]);
  await as('A');
  await db.query('SELECT update_club_meeting($1, $2)', [meeting.id, { starts_at: inDays(20) }]);
  assert.deepEqual((await reminders(meeting.id)).C, ['rsvp_1d', 'rsvp_3d', 'rsvp_7d']);
});

step('cancel: everyone sees it in Atividade, push only for those who had answered; reminders stop', async () => {
  const meeting = await scheduled(10);
  await as('C');
  await db.query("SELECT set_meeting_rsvp($1, 'going')", [meeting.id]);
  await as('D');
  assert.equal(await failure('cancel_club_meeting($1)', [meeting.id]), 'Action not permitted');
  await as('A');
  const cancelled = await call<Meeting & { cancel_reason: string }>('cancel_club_meeting($1, $2)', [meeting.id, 'Choveu']);
  assert.deepEqual([cancelled.status, cancelled.cancel_reason], ['cancelled', 'Choveu']);
  const push = async (key: UserKey) => (await notifications(key, 'meeting_cancelled')).map(n => n.push);
  assert.deepEqual([await push('B'), await push('C'), await push('D'), await push('A')], [[null], ['user_pending'], [null], []]);
  assert.deepEqual(await reminders(meeting.id), {});
  await as('A');
  assert.equal(await failure('cancel_club_meeting($1)', [meeting.id]), 'meeting_invalid_state');
  assert.equal(await failure("set_meeting_rsvp($1, 'going')", [meeting.id]), 'meeting_not_scheduled');
  assert.equal(await failure('update_club_meeting($1, $2)', [meeting.id, { title: 'x' }]), 'meeting_invalid_state');
  // A proposer withdraws a pending proposal; only people involved hear about it.
  await as('C');
  const proposal = await call<Meeting>('create_club_meeting($1)', [w.CLUB]);
  assert.equal((await call<Meeting>('cancel_club_meeting($1)', [proposal.id])).status, 'cancelled');
  assert.equal((await notifications('D', 'meeting_cancelled')).length, 1, 'D was not involved in the proposal');
});

step('done: only an admin, only once the date has come; history keeps it', async () => {
  const meeting = await scheduled(10);
  await as('A');
  assert.equal(await failure('complete_club_meeting($1)', [meeting.id]), 'meeting_not_started');
  await asRoot();
  await db.query("UPDATE club_meetings SET starts_at = now() - interval '2 hours' WHERE id = $1", [meeting.id]);
  await as('C');
  assert.equal(await failure('complete_club_meeting($1)', [meeting.id]), 'Action not permitted');
  await as('B');
  assert.equal((await call<Meeting>('complete_club_meeting($1)', [meeting.id])).status, 'done');
  assert.equal(await failure('complete_club_meeting($1)', [meeting.id]), 'meeting_invalid_state');
  assert.deepEqual(await call('club_meetings_overview($1)', [w.CLUB]), []);
  const history = await call<Array<Record<string, any>>>('club_meetings_overview($1, true)', [w.CLUB]);
  assert.deepEqual(history.map(m => [m.id, m.status, m.cycle_id]), [[meeting.id, 'done', w.CYCLE]]);
});

step('limits: 20 open meetings per club, 3 pending proposals per member', async () => {
  await as('C');
  for (let n = 0; n < 3; n++) await db.query('SELECT create_club_meeting($1)', [w.CLUB]);
  assert.equal(await failure('create_club_meeting($1)', [w.CLUB]), 'meeting_proposal_limit');
  await as('A');
  for (let n = 0; n < 17; n++) await db.query('SELECT create_club_meeting($1)', [w.CLUB]);
  assert.equal(await failure('create_club_meeting($1)', [w.CLUB]), 'meeting_limit_reached');
});
