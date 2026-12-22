import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attendanceRows, canMeetingAction, canRemoveMeetingOption, canTransitionMeeting, DECIDE_LATER, DECIDE_OTHER, isLeadingOption, isMeetingChanged, MEETING_CHANGED_LABEL, MEETING_DATE_UNKNOWN_LABEL,
  defaultMeetingGame, isMeetingOpen, leadingMeetingOption, meetingGameChoices, meetingGameOf, meetingActions, meetingCreatedMessage, meetingTabOf, MEETING_TAB_VALUES, meetingDecision, meetingEditChanges, meetingLabel, meetingOptionVotesLabel,
  meetingPlanningCue, meetingReminderSchedule, meetingsAhead, meetingTransitions, nextMeeting, nextMeetingPrompt, nextMeetingReminder, rsvpAnsweredMessage, rsvpReasonPrompt,
  rsvpReasonSuggested, showsAttendance, sortMeetingOptions, splitMeetings, withDetailRsvp, withOptionVote, withSummaryRsvp,
  type ClubMeetingDetail, type ClubMeetingSummary, type MeetingStatus,
} from './meetings';

const now = new Date('2026-11-24T12:00:00Z');
const at = (days: number, hours = 0) => new Date(now.getTime() + days * 86400e3 + hours * 3600e3).toISOString();
const owner = { userId: 'owner', role: 'owner' as const };
const admin = { userId: 'admin', role: 'admin' as const };
const member = { userId: 'member', role: 'member' as const };
const proposer = { userId: 'proposer', role: 'member' as const };
const outsider = { userId: 'outsider', role: null };
const meeting = (status: MeetingStatus, starts_at: string | null = null) => ({ status, starts_at, created_by: 'proposer' });

test('state machine: proposed -> planning -> scheduled -> done, cancel from any open state', () => {
  assert.deepEqual(meetingTransitions('proposed'), ['planning', 'scheduled', 'cancelled']);
  assert.equal(canTransitionMeeting('planning', 'scheduled'), true);
  assert.equal(canTransitionMeeting('scheduled', 'done'), true);
  assert.equal(canTransitionMeeting('planning', 'done'), false);
  assert.equal(canTransitionMeeting('scheduled', 'planning'), false);
  for (const closed of ['cancelled', 'done'] as const) assert.deepEqual(meetingTransitions(closed), []);
  assert.deepEqual((['proposed', 'planning', 'scheduled', 'cancelled', 'done'] as const).map(isMeetingOpen), [true, true, true, false, false]);
});

test('actions per role and state match the RPC rules', () => {
  assert.deepEqual(meetingActions(meeting('proposed'), admin, now), ['suggest', 'vote', 'approve', 'decide', 'edit', 'cancel']);
  assert.deepEqual(meetingActions(meeting('proposed'), proposer, now), ['suggest', 'vote', 'edit', 'cancel']);
  assert.deepEqual(meetingActions(meeting('proposed'), member, now), ['suggest', 'vote']);
  assert.deepEqual(meetingActions(meeting('planning'), owner, now), ['suggest', 'vote', 'decide', 'edit', 'cancel']);
  assert.deepEqual(meetingActions(meeting('planning'), proposer, now), ['suggest', 'vote'], 'once approved the proposer is a member like any other');
  assert.deepEqual(meetingActions(meeting('scheduled', at(3)), member, now), ['rsvp']);
  assert.deepEqual(meetingActions(meeting('scheduled', at(3)), admin, now), ['rsvp', 'edit', 'reschedule', 'cancel']);
  assert.equal(canMeetingAction('complete', meeting('scheduled', at(0, -1)), admin, now), true, 'done only after the date');
  assert.equal(canMeetingAction('complete', meeting('scheduled', at(0, 1)), admin, now), false);
  for (const closed of ['cancelled', 'done'] as const) assert.deepEqual(meetingActions(meeting(closed, at(-1)), owner, now), []);
  assert.deepEqual(meetingActions(meeting('scheduled', at(3)), outsider, now), []);
});

test('reminders escalate with the answer: none 7/3/1 days, maybe 2 days, going 3 hours', () => {
  const scheduled = meeting('scheduled', at(10));
  assert.deepEqual(meetingReminderSchedule(scheduled, null, now).map(r => [r.kind, r.dueAt.toISOString()]),
    [['rsvp_7d', at(3)], ['rsvp_3d', at(7)], ['rsvp_1d', at(9)]]);
  assert.deepEqual(meetingReminderSchedule(scheduled, 'maybe', now).map(r => [r.kind, r.dueAt.toISOString()]), [['maybe_2d', at(8)]]);
  assert.deepEqual(meetingReminderSchedule(scheduled, 'going', now).map(r => [r.kind, r.dueAt.toISOString()]), [['going_3h', at(10, -3)]]);
  assert.deepEqual(meetingReminderSchedule(scheduled, 'not_going', now), []);
  assert.equal(nextMeetingReminder(scheduled, null, now)?.kind, 'rsvp_7d');
});

test('reminders: moments in the past are skipped; only scheduled future meetings have any', () => {
  assert.deepEqual(meetingReminderSchedule(meeting('scheduled', at(2, 12)), null, now).map(r => r.kind), ['rsvp_1d']);
  assert.deepEqual(meetingReminderSchedule(meeting('scheduled', at(2)), 'maybe', now), [], 'exactly two days away is already due');
  assert.deepEqual(meetingReminderSchedule(meeting('scheduled', at(0, 2)), 'going', now), []);
  assert.deepEqual(meetingReminderSchedule(meeting('scheduled', at(-1)), null, now), []);
  assert.deepEqual(meetingReminderSchedule(meeting('planning', at(10)), null, now), []);
  assert.deepEqual(meetingReminderSchedule(meeting('cancelled', at(10)), 'going', now), []);
  assert.equal(nextMeetingReminder(meeting('scheduled', null), null, now), null);
});

test('labels, the "alterado" mark and the suggested reason', () => {
  assert.equal(meetingLabel({ title: '  Noite de jogo ' }), 'Noite de jogo');
  assert.equal(meetingLabel({ title: null, label: 'Encontro de Hades' }), 'Encontro de Hades');
  assert.equal(meetingLabel({ title: '' }, 'Celeste'), 'Encontro de Celeste');
  assert.equal(meetingLabel({ title: null }), 'Encontro do clube');
  assert.equal(meetingLabel({ title: null, awaiting_next_cycle: true }), 'Encontro do próximo jogo');
  assert.equal(meetingLabel({ title: 'Encontro de Chrono Trigger', awaiting_next_cycle: true }), 'Encontro de Chrono Trigger');
  assert.equal(isMeetingChanged({ status: 'scheduled', changed_at: at(-1) }), true);
  assert.equal(isMeetingChanged({ status: 'scheduled', changed_at: null }), false);
  assert.deepEqual([MEETING_CHANGED_LABEL, MEETING_DATE_UNKNOWN_LABEL], ['Alterado', 'Data a definir']);
  assert.deepEqual([rsvpReasonSuggested('going'), rsvpReasonSuggested('maybe'), rsvpReasonSuggested('not_going')], [false, true, true]);
});

test('poll ordering and the leading suggestion', () => {
  const options = [
    { id: 'p1', kind: 'place' as const, starts_at: null, votes: 1, created_at: at(-3) },
    { id: 't2', kind: 'time' as const, starts_at: at(9), votes: 3, created_at: at(-2) },
    { id: 'p2', kind: 'place' as const, starts_at: null, votes: 2, created_at: at(-1) },
    { id: 't1', kind: 'time' as const, starts_at: at(8), votes: 3, created_at: at(-1) },
    { id: 't3', kind: 'time' as const, starts_at: at(7), votes: 1, created_at: at(-1) },
  ];
  assert.deepEqual(sortMeetingOptions(options).map(o => o.id), ['t3', 't1', 't2', 'p2', 'p1']);
  assert.equal(leadingMeetingOption(options, 'time')?.id, 't1', 'most votes, earliest date on a tie');
  assert.equal(leadingMeetingOption(options, 'place')?.id, 'p2');
  assert.equal(leadingMeetingOption([], 'time'), null);
});

test('changing an answer moves one person between the counts of that meeting only', () => {
  const summary = (id: string): ClubMeetingSummary => ({
    id, club_id: 'club', cycle_id: null, title: null, status: 'scheduled', mode: 'online', starts_at: at(2),
    location_name: null, location_url: null, notes: null, created_by: null, decided_by: null, decided_at: null,
    changed_at: null, cancelled_at: null, cancel_reason: null, completed_at: null, created_at: at(-1), updated_at: at(-1),
    label: 'Encontro', counts: { going: 2, maybe: 1, not_going: 0 }, my_rsvp: 'going', option_count: 0, my_vote_count: 0,
  });
  const [changed, other] = withSummaryRsvp([summary('a'), summary('b')], 'a', 'not_going');
  assert.equal(changed.my_rsvp, 'not_going');
  assert.deepEqual(changed.counts, { going: 1, maybe: 1, not_going: 1 });
  assert.deepEqual(other, summary('b'));
});

const row = (id: string, status: MeetingStatus, starts_at: string | null, updated_at = at(-30)) => ({ id, status, starts_at, updated_at });

test('meetings list: upcoming by date, planning as given, past newest first; next meeting', () => {
  const list = [
    row('later', 'scheduled', at(9)),
    row('soon', 'scheduled', at(2)),
    row('poll', 'planning', null),
    row('idea', 'proposed', null),
    row('old', 'done', at(-20)),
    row('dropped', 'cancelled', null, at(-2)),
  ];
  const split = splitMeetings(list);
  assert.deepEqual(split.upcoming.map(m => m.id), ['soon', 'later']);
  assert.deepEqual(split.planning.map(m => m.id), ['poll', 'idea']);
  assert.deepEqual(split.past.map(m => m.id), ['dropped', 'old']);
  assert.equal(nextMeeting(list, now.getTime())?.id, 'soon');
  assert.equal(nextMeeting([row('past', 'scheduled', at(0, -7)), row('idea', 'proposed', null)], now.getTime())?.id, 'idea', 'six hours after the start a meeting stops being next');
  assert.equal(nextMeeting([], now.getTime()), null);
  assert.deepEqual(meetingsAhead(list, now.getTime()).map(m => m.id), ['soon', 'later', 'poll', 'idea'], 'dated first, then polls, then proposals; closed meetings never');
  assert.deepEqual(meetingsAhead([row('idea', 'proposed', null), row('poll', 'planning', null), row('past', 'scheduled', at(0, -7))], now.getTime()).map(m => m.id), ['poll', 'idea']);
});

test('planning cue and copy', () => {
  assert.deepEqual(meetingPlanningCue({ status: 'proposed', option_count: 2, my_vote_count: 0 }), { kind: 'proposed' });
  assert.deepEqual(meetingPlanningCue({ status: 'planning', option_count: 0, my_vote_count: 0 }), { kind: 'suggest' });
  assert.deepEqual(meetingPlanningCue({ status: 'planning', option_count: 3, my_vote_count: 0 }), { kind: 'vote' });
  assert.deepEqual(meetingPlanningCue({ status: 'planning', option_count: 3, my_vote_count: 1 }), { kind: 'options', count: 3 });
  assert.deepEqual(['proposed', 'scheduled', 'planning'].map(s => meetingCreatedMessage(s as MeetingStatus)), ['Proposta enviada aos administradores', 'Encontro marcado', 'Encontro criado']);
  assert.equal(rsvpAnsweredMessage('maybe'), 'Resposta registrada: Talvez');
  assert.equal(rsvpAnsweredMessage(null), 'Resposta removida');
  assert.equal(rsvpReasonPrompt('not_going').title, 'Quer dizer o motivo?');
  assert.deepEqual([0, 1, 4].map(meetingOptionVotesLabel), ['Ninguém marcou ainda', '1 pode', '4 podem']);
});

const base = { title: 'Noite', mode: 'in_person' as const, notes: null, starts_at: '2026-12-20T22:00:00.000Z', location_name: 'Café', location_url: null };
const values = { title: 'Noite', mode: 'in_person' as const, notes: '', startsAt: '2026-12-20T22:00:00.000Z', placeName: 'Café', placeUrl: '', game: null };

test('edit sends only what changed; date and place only when rescheduling is allowed', () => {
  assert.deepEqual(meetingEditChanges(base, values, true), {});
  assert.deepEqual(meetingEditChanges(base, { ...values, title: '  ', notes: ' levar ' }, true), { title: null, notes: 'levar' });
  const moved = { ...values, startsAt: '2026-12-21T22:00:00.000Z', placeName: 'Bar', placeUrl: 'https://m' };
  assert.deepEqual(meetingEditChanges(base, moved, true), { starts_at: '2026-12-21T22:00:00.000Z', location_name: 'Bar', location_url: 'https://m' });
  assert.deepEqual(meetingEditChanges(base, moved, false), {}, 'without reschedule rights date and place are never sent');
  assert.deepEqual(meetingEditChanges(base, { ...values, startsAt: null }, true), {}, 'a cleared date is not sent');
  assert.deepEqual(meetingEditChanges(base, { ...values, game: 'current' }, false, 'current'), {}, 'an unchanged game is not sent');
  assert.deepEqual(meetingEditChanges(base, { ...values, game: 'next' }, false, 'current'), { game: 'next' });
  assert.deepEqual(meetingEditChanges(base, values, false, null), {}, 'a meeting of an older cycle keeps it until a choice is made');
  assert.deepEqual(meetingEditChanges(base, { ...values, game: 'current' }, false, null), { game: 'current' });
});

test('game choice: the date picks the default, and an existing meeting reads back its choice', () => {
  assert.equal(defaultMeetingGame(null, '2026-12'), 'current', 'no date yet: the current game');
  assert.equal(defaultMeetingGame('2026-12-20T22:00:00.000Z', '2026-12'), 'current');
  assert.equal(defaultMeetingGame('2027-01-01T02:00:00.000Z', '2026-12'), 'current', 'still 31 Dec at 23:00 in the club time zone');
  assert.equal(defaultMeetingGame('2027-01-09T22:00:00.000Z', '2026-12'), 'next', 'after the month of the current cycle');
  assert.equal(defaultMeetingGame('2027-01-09T22:00:00.000Z', '2026-11'), 'next', 'the production case: 9 Jan while November is still active');
  assert.equal(defaultMeetingGame('2026-11-30T22:00:00.000Z', '2026-12'), 'current', 'a date before the cycle month is not the next game');
  assert.equal(defaultMeetingGame(null, null), 'next', 'no current cycle: the next game');
  assert.equal(defaultMeetingGame('not a date', '2026-12'), 'current');
  assert.equal(meetingGameOf({ cycle_id: 'c1', awaiting_next_cycle: false }, 'c1'), 'current');
  assert.equal(meetingGameOf({ cycle_id: null, awaiting_next_cycle: true }, 'c1'), 'next');
  assert.equal(meetingGameOf({ cycle_id: null, awaiting_next_cycle: false }, 'c1'), 'none');
  assert.equal(meetingGameOf({ cycle_id: null }, 'c1'), 'none', 'rows from before the column existed');
  assert.equal(meetingGameOf({ cycle_id: 'old', awaiting_next_cycle: false }, 'c1'), null, 'bound to an older cycle');
  assert.deepEqual(meetingGameChoices(true), ['current', 'next', 'none']);
  assert.deepEqual(meetingGameChoices(false), ['next', 'none']);
});

test('decision: suggested options, another date, later place, and the errors', () => {
  const options = [{ id: 't1', kind: 'time' as const }, { id: 'p1', kind: 'place' as const }];
  const ok = meetingDecision(options, { time: 't1', place: 'p1', startsAt: null, placeName: 'x', placeUrl: 'y' });
  assert.deepEqual(ok, { ok: true, decision: { timeOption: 't1', placeOption: 'p1', startsAt: null, placeName: '', placeUrl: '' } });
  const other = meetingDecision(options, { time: DECIDE_OTHER, place: DECIDE_OTHER, startsAt: 'iso', placeName: 'Bar', placeUrl: 'u' });
  assert.deepEqual(other, { ok: true, decision: { timeOption: null, placeOption: null, startsAt: 'iso', placeName: 'Bar', placeUrl: 'u' } });
  assert.deepEqual(meetingDecision(options, { time: DECIDE_OTHER, place: DECIDE_LATER, startsAt: null, placeName: '', placeUrl: '' }), {
    ok: false,
    error: 'Escolha uma das datas sugeridas ou informe a data e a hora.',
  });
  assert.equal(meetingDecision(options, { time: 't1', place: DECIDE_OTHER, startsAt: null, placeName: ' ', placeUrl: '' }).ok, false);
  const removed = meetingDecision(options, { time: 'gone', place: 'gone', startsAt: 'iso', placeName: '', placeUrl: '' });
  assert.deepEqual(removed, { ok: true, decision: { timeOption: null, placeOption: null, startsAt: 'iso', placeName: '', placeUrl: '' } }, 'a removed option falls back to another date and a later place');
});

const detail = (): ClubMeetingDetail => ({
  meeting: { id: 'm', club_id: 'c', cycle_id: null, title: null, status: 'scheduled', mode: 'in_person', starts_at: at(3), location_name: null, location_url: null, notes: null, created_by: 'a', decided_by: null, decided_at: null, changed_at: null, cancelled_at: null, cancel_reason: null, completed_at: null, created_at: at(-3), updated_at: at(-3), label: 'Encontro' },
  my_role: 'member',
  options: [{ id: 'o', kind: 'time', starts_at: at(3), location_name: null, location_url: null, proposed_by: 'b', created_at: at(-1), votes: 1, voter_ids: ['b'], mine: false }],
  rsvps: [{ user_id: 'b', status: 'maybe', reason: null, updated_at: at(-1) }],
  my_rsvp: null,
  counts: { going: 0, maybe: 1, not_going: 0, pending: 2, members: 3 },
  members: [
    { id: 'me', role: 'member', name: 'Zé', avatar_url: null },
    { id: 'b', role: 'admin', name: 'Bia', avatar_url: null },
    { id: 'c', role: 'member', name: 'Ana', avatar_url: null },
  ],
});

test('rsvp and availability update counts optimistically and undo exactly', () => {
  const going = withDetailRsvp(detail(), 'me', 'going', null, now);
  assert.deepEqual(going.counts, { going: 1, maybe: 1, not_going: 0, pending: 1, members: 3 });
  assert.deepEqual(going.my_rsvp, { status: 'going', reason: null, updated_at: now.toISOString() });
  const back = withDetailRsvp(going, 'me', null, null, now);
  assert.deepEqual(back.counts, detail().counts);
  assert.equal(back.rsvps.some(r => r.user_id === 'me'), false);
  const voted = withOptionVote(detail(), 'o', 'me', true);
  assert.deepEqual(voted.options[0], { ...detail().options[0], mine: true, voter_ids: ['b', 'me'], votes: 2 });
  assert.deepEqual(withOptionVote(voted, 'o', 'me', false).options[0], { ...detail().options[0], mine: false, voter_ids: ['b'], votes: 1 });
});

test('attendance lists answers first, then pending by name; closed meetings only answers', () => {
  assert.deepEqual(attendanceRows(detail()).map(r => r.member.id), ['b', 'c', 'me']);
  const done = { ...detail(), meeting: { ...detail().meeting, status: 'done' as const } };
  assert.deepEqual(attendanceRows(done).map(r => r.member.id), ['b']);
  assert.equal(showsAttendance({ meeting: { ...detail().meeting, status: 'planning' }, rsvps: [] }), false);
  assert.equal(showsAttendance(done), true);
});

test('options: leader badge and who removes a suggestion', () => {
  assert.equal(isLeadingOption({ id: 'o', votes: 2 }, 'o', 2), true);
  assert.equal(isLeadingOption({ id: 'o', votes: 2 }, 'o', 1), false, 'a single option is never "the most voted"');
  assert.equal(isLeadingOption({ id: 'o', votes: 0 }, 'o', 3), false);
  assert.equal(canRemoveMeetingOption({ proposed_by: 'b' }, member), false);
  assert.equal(canRemoveMeetingOption({ proposed_by: 'member' }, member), true);
  assert.equal(canRemoveMeetingOption({ proposed_by: 'b' }, admin), true);
  assert.equal(canRemoveMeetingOption({ proposed_by: 'b' }, owner), true);
});

test('next meeting prefers a scheduled one still on, then planning, then proposed', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const item = (id: string, status: MeetingStatus, starts_at: string | null) => ({ id, status, starts_at, updated_at: '2026-12-01T00:00:00Z' });
  const past = item('past', 'scheduled', '2026-12-09T12:00:00Z');
  const soon = item('soon', 'scheduled', '2026-12-12T20:00:00Z');
  const later = item('later', 'scheduled', '2026-12-20T20:00:00Z');
  const proposed = item('proposed', 'proposed', null);
  const planning = item('planning', 'planning', null);
  assert.equal(nextMeeting([later, past, soon, planning], now)?.id, 'soon');
  assert.equal(nextMeeting([past, proposed, planning], now)?.id, 'planning');
  assert.equal(nextMeeting([past, proposed], now)?.id, 'proposed');
  assert.equal(nextMeeting([past], now), null);
});

test('the next-meeting card asks for dates first, then for a vote, then thanks', () => {
  assert.deepEqual(nextMeetingPrompt({ option_count: 0, my_vote_count: 0 }), { message: 'Ainda sem sugestões de data.', action: 'Sugerir' });
  assert.deepEqual(nextMeetingPrompt({ option_count: 3, my_vote_count: 0 }), { message: 'Marque o que você pode.', action: 'Votar' });
  assert.deepEqual(nextMeetingPrompt({ option_count: 3, my_vote_count: 2 }), { message: 'Você já marcou o que pode.', action: 'Votar' });
});

test('the meeting page opens on its details unless the conversation is asked for', () => {
  assert.deepEqual(MEETING_TAB_VALUES, ['detalhes', 'conversa']);
  assert.equal(meetingTabOf('conversa'), 'conversa');
  assert.equal(meetingTabOf(null), 'detalhes');
  assert.equal(meetingTabOf('outra'), 'detalhes');
});
