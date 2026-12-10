import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canMeetingAction, canTransitionMeeting, isMeetingChanged, isMeetingOpen, leadingMeetingOption, meetingActions, meetingLabel,
  meetingReminderSchedule, meetingTransitions, nextMeeting, nextMeetingPrompt, nextMeetingReminder, rsvpReasonSuggested, sortMeetingOptions, withSummaryRsvp,
  type ClubMeetingSummary, type MeetingStatus,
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
  assert.equal(isMeetingChanged({ status: 'scheduled', changed_at: at(-1) }), true);
  assert.equal(isMeetingChanged({ status: 'scheduled', changed_at: null }), false);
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
