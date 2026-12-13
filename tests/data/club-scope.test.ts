import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  chooseActiveClub,
  createClubScopedClient,
  createDataClient,
  findClubBySlug,
  readClubMemberships,
  readClubPicture,
  scopedFetch,
  type ClubMembership,
} from '../../packages/data/src/index';

const CLUB = '00000000-0000-4000-8000-0000000000c1';
const API = 'http://127.0.0.1:54321';

type Sent = { url: URL; init?: RequestInit };

function recorder(body: unknown = []) {
  const sent: Sent[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: new URL(String(input)), init });
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return { sent, fetchImpl };
}

test('scopedFetch pins club tables to the club and leaves personal tables untouched', async () => {
  const { sent, fetchImpl } = recorder();
  const scoped = scopedFetch(CLUB, fetchImpl);
  await scoped(`${API}/rest/v1/backlogs?user_id=eq.u1`);
  await scoped(`${API}/rest/v1/votes?vote_month=eq.2026-12&club_id=eq.someone-else`);
  assert.equal(sent[0].url.searchParams.get('club_id'), null);
  assert.equal(sent[1].url.searchParams.get('club_id'), `eq.${CLUB}`);
  assert.equal(sent[1].url.searchParams.get('vote_month'), 'eq.2026-12');
});

test('scopedFetch stamps writes with the club and widens the votes conflict key', async () => {
  const { sent, fetchImpl } = recorder();
  const scoped = scopedFetch(CLUB, fetchImpl);
  await scoped(`${API}/rest/v1/votes?on_conflict=user_id,game_id,vote_month`, {
    method: 'POST',
    body: JSON.stringify({ user_id: 'u1', game_id: 'g1', vote_month: '2026-12', club_id: 'forged' }),
  });
  await scoped(`${API}/rest/v1/comment_reactions`, { method: 'POST', body: JSON.stringify([{ emoji: '🔥' }, { emoji: '💜' }]) });
  assert.equal(sent[0].url.searchParams.get('on_conflict'), 'club_id,user_id,game_id,vote_month');
  assert.deepEqual(JSON.parse(String(sent[0].init?.body)), { user_id: 'u1', game_id: 'g1', vote_month: '2026-12', club_id: CLUB });
  assert.deepEqual(JSON.parse(String(sent[1].init?.body)), [{ emoji: '🔥', club_id: CLUB }, { emoji: '💜', club_id: CLUB }]);
});

test('without a club, club tables are refused before any request', async () => {
  const { sent, fetchImpl } = recorder();
  const account = scopedFetch(null, fetchImpl);
  await assert.rejects(account(`${API}/rest/v1/club_cycles?select=*`), /Escolha um clube/);
  await account(`${API}/rest/v1/profiles?select=id`);
  assert.equal(sent.length, 1);
});

test('club-scoped client shares the account session and pins every club request', async () => {
  const { sent, fetchImpl } = recorder();
  const account = {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'account-token' } }, error: null }),
      marker: 'account-auth',
    },
  } as unknown as SupabaseClient;
  const scoped = createClubScopedClient(account, { url: API, key: 'anon-key', clubId: CLUB, fetch: fetchImpl });
  assert.equal((scoped.auth as unknown as { marker: string }).marker, 'account-auth');

  const client = createDataClient({ supabase: scoped, clubId: CLUB });
  await client.readCycles(false);
  const request = sent.at(-1);
  assert.ok(request);
  assert.equal(request.url.pathname, '/rest/v1/club_cycles');
  assert.equal(request.url.searchParams.get('club_id'), `eq.${CLUB}`);
  assert.equal(new Headers(request.init?.headers).get('Authorization'), 'Bearer account-token');
});

test('every club-scoped client rides the account realtime socket', async () => {
  const account = createClient(API, 'anon-key', { auth: { persistSession: false } });
  const first = createClubScopedClient(account, { url: API, key: 'anon-key', clubId: CLUB });
  const second = createClubScopedClient(account, { url: API, key: 'anon-key', clubId: 'club-2' });
  assert.equal(first.realtime, account.realtime);
  assert.equal(second.realtime, account.realtime);
  const channel = first.channel('club-topic');
  assert.deepEqual(account.getChannels(), [channel]);
  assert.deepEqual(second.getChannels(), [channel]);
});

function club(id: string, joinedAt: string, overrides: Partial<ClubMembership> = {}): ClubMembership {
  return { id, name: id, slug: `${id}-slug`, role: 'member', joinedAt, ...overrides };
}

test('active club: remembered choice while still a member, otherwise the most recently joined', () => {
  const older = club('older', '2026-01-01T00:00:00.000Z');
  const newer = club('newer', '2026-06-01T00:00:00.000Z');
  assert.equal(chooseActiveClub([older, newer], 'older')?.id, 'older');
  assert.equal(chooseActiveClub([older, newer], 'left-club')?.id, 'newer');
  assert.equal(chooseActiveClub([older, newer], null)?.id, 'newer');
  assert.equal(chooseActiveClub([], 'older'), null);
  assert.equal(findClubBySlug([older, newer], 'newer-slug')?.id, 'newer');
  assert.equal(findClubBySlug([older, newer], 'someone-else'), null);
});

test('memberships are read for the account, active only, by name', async () => {
  const { sent, fetchImpl } = recorder([
    { role: 'member', joined_at: '2026-01-01T00:00:00.000Z', clubs: { id: 'a', name: 'Clube A', slug: 'clube-a', archived_at: null, club_settings: { art: 4, picture_updated_at: null } } },
    { role: 'owner', joined_at: '2026-03-01T00:00:00.000Z', clubs: { id: 'b', name: 'Clube B', slug: 'clube-b', archived_at: null, club_settings: [{ art: null, picture_updated_at: '2026-11-30T10:00:00.000Z' }] } },
    { role: 'member', joined_at: '2026-02-01T00:00:00.000Z', clubs: null },
  ]);
  const supabase = createClient(API, 'anon-key', { global: { fetch: fetchImpl }, auth: { persistSession: false } });
  const clubs = await readClubMemberships(supabase, 'user-1');
  assert.deepEqual(clubs, [
    { id: 'a', name: 'Clube A', slug: 'clube-a', role: 'member', joinedAt: '2026-01-01T00:00:00.000Z', art: 4, pictureVersion: null },
    { id: 'b', name: 'Clube B', slug: 'clube-b', role: 'owner', joinedAt: '2026-03-01T00:00:00.000Z', art: null, pictureVersion: '2026-11-30T10:00:00.000Z' },
  ]);
  assert.match(sent[0].url.searchParams.get('select') ?? '', /club_settings\(art, ?picture_updated_at\)/);
  const query = sent[0].url.searchParams;
  assert.equal(sent[0].url.pathname, '/rest/v1/club_memberships');
  assert.equal(query.get('user_id'), 'eq.user-1');
  assert.equal(query.get('status'), 'eq.active');
});

test('club picture: stored url first, the inline image otherwise, with a normalised crop', async () => {
  const stored = recorder({ image_url: 'https://cdn.test/club.webp', image_data_url: 'data:image/png;base64,AA', crop: { x: 20, y: 140, zoom: 2 } });
  const withUrl = createClient(API, 'anon-key', { global: { fetch: stored.fetchImpl }, auth: { persistSession: false } });
  const picture = await readClubPicture(withUrl, CLUB);
  assert.deepEqual(picture, { url: 'https://cdn.test/club.webp', crop: { x: 20, y: 100, zoom: 2 } });
  assert.equal(stored.sent[0].url.pathname, '/rest/v1/club_pictures');
  assert.equal(stored.sent[0].url.searchParams.get('club_id'), `eq.${CLUB}`);

  const inline = recorder({ image_url: null, image_data_url: 'data:image/png;base64,AA', crop: null });
  const withInline = createClient(API, 'anon-key', { global: { fetch: inline.fetchImpl }, auth: { persistSession: false } });
  assert.deepEqual(await readClubPicture(withInline, CLUB), { url: 'data:image/png;base64,AA', crop: null });

  const none = recorder(null);
  const withNone = createClient(API, 'anon-key', { global: { fetch: none.fetchImpl }, auth: { persistSession: false } });
  assert.equal(await readClubPicture(withNone, CLUB), null);
});
