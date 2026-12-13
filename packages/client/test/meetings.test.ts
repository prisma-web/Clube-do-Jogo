import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { createDataClient } from '@clube-do-jogo/data';
import type { ClubMeeting, ClubMeetingDetail, ClubMeetingSummary } from '@clube-do-jogo/domain';
import { rsvpActions } from '../src/club-admin';
import { keys } from '../src/keys';
import type { ClientSession, Toast } from '../src/session';

const at = (day: number) => new Date(Date.UTC(2026, 11, 13 + day, 20)).toISOString();

function session(toasts: Toast[] = []): ClientSession {
  return {
    ready: true,
    userId: 'me',
    isDemo: false,
    sessionEpoch: 1,
    dataClient: createDataClient({ clubId: 'club-a' }),
    supabase: () => null,
    clubSupabase: () => null,
    newId: () => 'new-id',
    notify: { show: (toast) => void toasts.push(toast), dismiss: () => undefined },
  };
}

const meeting = (id: string, clubId: string): ClubMeeting => ({
  id, club_id: clubId, cycle_id: null, title: null, status: 'scheduled', mode: 'in_person', starts_at: at(3),
  location_name: null, location_url: null, notes: null, created_by: 'b', decided_by: null, decided_at: null,
  changed_at: null, cancelled_at: null, cancel_reason: null, completed_at: null, created_at: at(-3), updated_at: at(-3),
});

const summary = (id: string, clubId: string): ClubMeetingSummary => ({
  ...meeting(id, clubId), label: 'Encontro', counts: { going: 1, maybe: 0, not_going: 0 }, my_rsvp: null, option_count: 0, my_vote_count: 0,
});

const detail = (id: string): ClubMeetingDetail => ({
  meeting: { ...meeting(id, 'club-a'), label: 'Encontro' },
  my_role: 'member',
  options: [],
  rsvps: [{ user_id: 'b', status: 'going', reason: null, updated_at: at(-1) }],
  my_rsvp: null,
  counts: { going: 1, maybe: 0, not_going: 0, pending: 1, members: 2 },
  members: [
    { id: 'me', role: 'member', name: 'Zé', avatar_url: null },
    { id: 'b', role: 'admin', name: 'Bia', avatar_url: null },
  ],
});

function seeded(s: ClientSession) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(keys.meetings(s, 'club-a'), [summary('m', 'club-a'), summary('other', 'club-a')]);
  queryClient.setQueryData(keys.meetings(s, 'club-b'), [summary('far', 'club-b')]);
  queryClient.setQueryData(keys.meeting(s, 'm'), detail('m'));
  return queryClient;
}

test('an answer reaches every cached view of that meeting at once: the club lists and the meeting page', async () => {
  const s = session();
  const queryClient = seeded(s);
  let release: () => void = () => undefined;
  const sent = new Promise<void>((resolve) => (release = resolve));
  const saving = rsvpActions(queryClient, s).save('m', { status: 'going', reason: null }, { status: null, reason: null }, () => sent);
  await new Promise((resolve) => setImmediate(resolve));

  const [answered, untouched] = queryClient.getQueryData<ClubMeetingSummary[]>(keys.meetings(s, 'club-a')) ?? [];
  assert.equal(answered.my_rsvp, 'going');
  assert.deepEqual(answered.counts, { going: 2, maybe: 0, not_going: 0 });
  assert.equal(untouched.my_rsvp, null);
  assert.deepEqual(queryClient.getQueryData(keys.meetings(s, 'club-b')), [summary('far', 'club-b')]);
  const page = queryClient.getQueryData<ClubMeetingDetail>(keys.meeting(s, 'm'));
  assert.equal(page?.my_rsvp?.status, 'going');
  assert.equal(page?.counts.pending, 0);

  release();
  assert.equal(await saving, true);
  assert.equal(queryClient.getQueryState(keys.meetings(s, 'club-a'))?.isInvalidated, true, 'the lists refetch once the answer is saved');
  assert.equal(queryClient.getQueryState(keys.meeting(s, 'm'))?.isInvalidated, true, 'the meeting page refetches once the answer is saved');
});

test('a failed answer puts the previous one back everywhere and says so', async () => {
  const toasts: Toast[] = [];
  const s = session(toasts);
  const queryClient = seeded(s);
  const saved = await rsvpActions(queryClient, s).save('m', { status: 'not_going', reason: 'Viagem' }, { status: null, reason: null }, () => Promise.reject(new Error('offline')));

  assert.equal(saved, false);
  assert.equal(queryClient.getQueryData<ClubMeetingSummary[]>(keys.meetings(s, 'club-a'))?.[0].my_rsvp, null);
  assert.deepEqual(queryClient.getQueryData<ClubMeetingSummary[]>(keys.meetings(s, 'club-a'))?.[0].counts, summary('m', 'club-a').counts);
  assert.equal(queryClient.getQueryData<ClubMeetingDetail>(keys.meeting(s, 'm'))?.my_rsvp, null);
  assert.deepEqual(queryClient.getQueryData<ClubMeetingDetail>(keys.meeting(s, 'm'))?.counts, detail('m').counts);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].tone, 'error');
  assert.equal(queryClient.getQueryState(keys.meetings(s, 'club-a'))?.isInvalidated, true);
});
