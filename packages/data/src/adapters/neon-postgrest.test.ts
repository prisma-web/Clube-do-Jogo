import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { saveClubSettings } from '../club-admin';
import { setScopedClubGame, undoCycleChange } from '../club-cycles';
import { manageClubMember } from '../club-members';
import { cancelMeeting, createMeeting, decideMeeting, setOptionVote, setRsvp } from '../meetings';
import { markNotificationsRead } from '../notifications';
import { acknowledgeRewardGrant } from '../rewards';
import type { DataSupabaseClient } from '../supabase';
import { deleteThreadMessage, postThreadMessage, setThreadReaction } from '../threads';
import { CLUB_REQUIRED_MESSAGE } from '../club-scope';
import { createCfAuthPort } from './cf-auth';
import { createNeonDatabasePort, REALTIME_WRITE_RPCS, type NeonDatabaseOptions } from './neon-postgrest';

const POSTGREST = 'https://ep-club.apirest.sa-east-1.aws.neon.tech/neondb/rest/v1';
const API = 'https://api.test';
const CLUB = '33333333-3333-4333-8333-333333333333';
const USER = '11111111-1111-4111-8111-111111111111';
const THREAD = '55555555-5555-4555-8555-555555555555';
const MESSAGE = '66666666-6666-4666-8666-666666666666';
const MEETING = '77777777-7777-4777-8777-777777777777';
const N1 = '88888888-8888-4888-8888-888888888888';
const N2 = '99999999-9999-4999-8999-999999999999';

type Sent = { url: URL; method: string; headers: Headers; body: unknown; signal: AbortSignal | null };
type Reply = { status?: number; body?: unknown; statusText?: string };

function setup(overrides: Partial<NeonDatabaseOptions> = {}, reply: (sent: Sent) => Reply = () => ({ body: null })) {
  const sent: Sent[] = [];
  const tokenCalls: Array<boolean> = [];
  let token = 1;
  const db = createNeonDatabasePort({
    postgrestUrl: POSTGREST,
    cfApiBaseUrl: API,
    getAccessToken: async options => {
      tokenCalls.push(options?.forceRefresh === true);
      if (options?.forceRefresh) token += 1;
      return `access-${token}`;
    },
    fetch: async (input, init) => {
      const raw = typeof init?.body === 'string' ? init.body : undefined;
      const call: Sent = {
        url: new URL(String(input instanceof URL ? input.href : input)),
        method: init?.method ?? 'GET',
        headers: new Headers(init?.headers),
        body: raw ? JSON.parse(raw) : undefined,
        signal: init?.signal ?? null,
      };
      sent.push(call);
      const answer = reply(call);
      if (answer.status === 204) return new Response(null, { status: 204 });
      return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
        status: answer.status ?? 200,
        statusText: answer.statusText ?? '',
        headers: { 'content-type': 'application/json' },
      });
    },
    ...overrides,
  });
  return { db: db as DataSupabaseClient, sent, tokenCalls };
}

async function flush() {
  for (let i = 0; i < 10; i += 1) await new Promise(resolve => setImmediate(resolve));
}

const writeOf = (call: Sent) => ({ path: call.url.pathname.replace('/v1/realtime/writes/', ''), ...(call.body as object) });

describe('createNeonDatabasePort', () => {
  it('requires the Neon Data API URL ending in /rest/v1', () => {
    assert.throws(() => createNeonDatabasePort({ postgrestUrl: 'https://db.test/neondb', getAccessToken: async () => null }), /rest\/v1/);
  });

  it('sends every read to the Neon Data API with a fresh bearer and no Supabase headers', async () => {
    const { db, sent, tokenCalls } = setup({}, () => ({ body: [{ id: 'g1' }] }));
    const { data, error, status } = await db.from('games').select('id').eq('id', 'g1');
    assert.equal(error, null);
    assert.equal(status, 200);
    assert.deepEqual(data, [{ id: 'g1' }]);
    assert.equal(sent[0].url.origin + sent[0].url.pathname, `${POSTGREST}/games`);
    assert.equal(sent[0].url.searchParams.get('id'), 'eq.g1');
    assert.equal(sent[0].headers.get('authorization'), 'Bearer access-1');
    assert.equal(sent[0].headers.has('apikey'), false);
    assert.equal(sent[0].headers.has('x-client-info'), false);
    await db.rpc('thread_messages', { thread_kind: 'cycle', thread_id: THREAD });
    assert.equal(sent[1].url.origin + sent[1].url.pathname, `${POSTGREST}/rpc/thread_messages`);
    assert.deepEqual(tokenCalls, [false, false]);
  });

  it('sends the configured apikey and leaves the authorization out when signed out', async () => {
    const { db, sent } = setup({ apikey: 'publishable', getAccessToken: async () => null }, () => ({ body: [] }));
    await db.from('games').select('id');
    assert.equal(sent[0].headers.get('apikey'), 'publishable');
    assert.equal(sent[0].headers.has('authorization'), false);
  });

  it('retries once with a force-refreshed token after a 401', async () => {
    const { db, sent, tokenCalls } = setup({}, call =>
      call.headers.get('authorization') === 'Bearer access-1' ? { status: 401, body: { code: 'PGRST301', message: 'JWT expired' } } : { body: [{ id: 'g1' }] },
    );
    const { data, error } = await db.from('games').select('id');
    assert.equal(error, null);
    assert.deepEqual(data, [{ id: 'g1' }]);
    assert.deepEqual(
      sent.map(call => call.headers.get('authorization')),
      ['Bearer access-1', 'Bearer access-2'],
    );
    assert.deepEqual(tokenCalls, [false, true]);
  });

  it('does not retry when the forced refresh brings back the same token', async () => {
    const { db, sent } = setup({ getAccessToken: async () => 'same' }, () => ({ status: 401, body: { code: 'PGRST301', message: 'JWT expired' } }));
    const { error, status } = await db.from('games').select('id');
    assert.equal(status, 401);
    assert.equal(error?.message, 'JWT expired');
    assert.equal(sent.length, 1);
  });

  it('keeps club scoping on club tables', async () => {
    const { db, sent } = setup({ clubId: CLUB }, () => ({ body: [] }));
    await db.from('votes').select('game_id');
    assert.equal(sent[0].url.searchParams.get('club_id'), `eq.${CLUB}`);
  });

  it('refuses club tables without a club and still bounds every read with a timeout', async () => {
    for (const overrides of [{}, { clubId: null }]) {
      const { db, sent } = setup(overrides, () => ({ body: [] }));
      const { error } = await db.from('votes').select('game_id').retry(false);
      assert.match(error?.message ?? '', new RegExp(CLUB_REQUIRED_MESSAGE));
      assert.equal(sent.length, 0);
      const games = await db.from('games').select('id');
      assert.equal(games.error, null);
      assert.ok(sent[0].signal instanceof AbortSignal);
    }
  });

  it('cancels the body of the refused response before retrying', async () => {
    let cancelled = false;
    const { db } = setup({
      fetch: async (_input, init) =>
        new Headers(init?.headers).get('authorization') === 'Bearer access-1'
          ? new Response(new ReadableStream({ cancel: () => void (cancelled = true) }), { status: 401 })
          : Response.json([{ id: 'g1' }]),
    });
    const { data } = await db.from('games').select('id');
    assert.deepEqual(data, [{ id: 'g1' }]);
    assert.equal(cancelled, true);
  });

  it('refreshes once for staggered 401s on the same stale token', async () => {
    let issued = 0;
    const auth = createCfAuthPort({
      baseUrl: API,
      platform: 'web',
      fetch: async () => Response.json({ access_token: `access-${++issued}`, expires_in: 900, user: { id: USER } }),
    });
    const refused: Array<() => void> = [];
    const { db } = setup({
      getAccessToken: tokenOptions => auth.getAccessToken(tokenOptions),
      fetch: (_input, init) =>
        new Headers(init?.headers).get('authorization') === 'Bearer access-1'
          ? new Promise<Response>(resolve => refused.push(() => resolve(Response.json({ message: 'JWT expired' }, { status: 401 }))))
          : Promise.resolve(Response.json([{ id: 'g1' }])),
    });
    try {
      assert.equal(await auth.getAccessToken(), 'access-1');
      const reads = Array.from({ length: 5 }, () => Promise.resolve(db.from('games').select('id')));
      await flush();
      assert.equal(refused.length, 5);
      for (const refuse of refused) {
        refuse();
        await flush();
      }
      const results = await Promise.all(reads);
      assert.deepEqual(
        results.map(result => result.data),
        Array.from({ length: 5 }, () => [{ id: 'g1' }]),
      );
      assert.equal(issued, 2);
    } finally {
      auth.close();
    }
  });
});

describe('realtime writes through cf-api', () => {
  it('routes every realtime RPC to its /v1/realtime/writes action', async () => {
    const cases: Array<[string, Record<string, unknown>, { path: string; action: string; args: Record<string, unknown> }]> = [
      ['post_thread_message', { thread_kind: 'cycle', thread_id: THREAD, message_body: 'oi' }, { path: 'cycle-comments', action: 'create', args: { thread_id: THREAD, message_body: 'oi' } }],
      ['edit_thread_message', { thread_kind: 'meeting', message_id: MESSAGE, message_body: 'b' }, { path: 'club-messages', action: 'edit', args: { message_id: MESSAGE, message_body: 'b' } }],
      ['delete_thread_message', { thread_kind: 'meeting', message_id: MESSAGE }, { path: 'club-messages', action: 'delete', args: { message_id: MESSAGE } }],
      ['set_thread_reaction', { thread_kind: 'cycle', message_id: MESSAGE, reaction: 'x', enabled: true }, { path: 'comment-reactions', action: 'add', args: { message_id: MESSAGE, reaction: 'x' } }],
      ['set_thread_reaction', { thread_kind: 'meeting', message_id: MESSAGE, reaction: 'x', enabled: false }, { path: 'club-message-reactions', action: 'remove', args: { message_id: MESSAGE, reaction: 'x' } }],
      ['set_scoped_club_game', { target_club: CLUB, selected_game_id: 'g', mode: 'replace' }, { path: 'club-cycles', action: 'set-game', args: { target_club: CLUB, selected_game_id: 'g', mode: 'replace' } }],
      ['scoped_cycle_undo', { change_event_id: N1, force_delete: true }, { path: 'club-cycles', action: 'undo', args: { change_event_id: N1, force_delete: true } }],
      ['scoped_cycle_redo', { change_event_id: N1 }, { path: 'club-cycles', action: 'redo', args: { change_event_id: N1 } }],
      ['create_club_meeting', { target_club: CLUB, meeting_mode: 'online' }, { path: 'club-meetings', action: 'create', args: { target_club: CLUB, meeting_mode: 'online' } }],
      ['approve_club_meeting', { target_meeting: MEETING }, { path: 'club-meetings', action: 'approve', args: { target_meeting: MEETING } }],
      ['add_meeting_option', { target_meeting: MEETING, option_kind: 'time' }, { path: 'club-meetings', action: 'add-option', args: { target_meeting: MEETING, option_kind: 'time' } }],
      ['remove_meeting_option', { target_option: N1 }, { path: 'club-meetings', action: 'remove-option', args: { target_option: N1 } }],
      ['set_meeting_option_vote', { target_option: N1, available: true }, { path: 'club-meetings', action: 'option-vote', args: { target_option: N1, available: true } }],
      ['decide_club_meeting', { target_meeting: MEETING }, { path: 'club-meetings', action: 'decide', args: { target_meeting: MEETING } }],
      ['update_club_meeting', { target_meeting: MEETING, changes: { title: 't' } }, { path: 'club-meetings', action: 'update', args: { target_meeting: MEETING, changes: { title: 't' } } }],
      ['cancel_club_meeting', { target_meeting: MEETING, reason: null }, { path: 'club-meetings', action: 'cancel', args: { target_meeting: MEETING, reason: null } }],
      ['complete_club_meeting', { target_meeting: MEETING }, { path: 'club-meetings', action: 'complete', args: { target_meeting: MEETING } }],
      ['set_meeting_rsvp', { target_meeting: MEETING, rsvp_status: 'going' }, { path: 'club-meetings', action: 'rsvp', args: { target_meeting: MEETING, rsvp_status: 'going' } }],
      ['manage_club_member', { target_club: CLUB, target_user: USER, action: 'admin' }, { path: 'club-memberships', action: 'manage', args: { target_club: CLUB, target_user: USER, action: 'admin' } }],
      ['accept_club_invite', { invite_hash: 'h' }, { path: 'club-memberships', action: 'join', args: { invite_hash: 'h' } }],
      ['redeem_club_invite', { token_or_code: 'c' }, { path: 'club-memberships', action: 'redeem', args: { token_or_code: 'c' } }],
      ['set_club_votes_revealed', { target_club: CLUB, revealed: true }, { path: 'club-settings', action: 'reveal', args: { target_club: CLUB, revealed: true } }],
      ['mark_notifications_read', {}, { path: 'notifications', action: 'read', args: {} }],
      ['acknowledge_reward_grant', { target_grant_id: N1 }, { path: 'reward-grants', action: 'acknowledge', args: { target_grant_id: N1 } }],
      ['set_goty_event_settings', { target_edition_year: 2026, next_status: null }, { path: 'goty-events', action: 'settings', args: { target_edition_year: 2026, next_status: null } }],
      ['set_goty_category_winner', { target_category_id: 'best', target_winner_nominee_id: null }, { path: 'goty-categories', action: 'winner', args: { target_category_id: 'best', target_winner_nominee_id: null } }],
    ];
    const { db, sent } = setup({}, () => ({ body: null }));
    for (const [name, args] of cases) await db.rpc(name as 'thread_messages', args as never);
    assert.deepEqual(sent.map(writeOf), cases.map(([, , expected]) => expected));
    for (const call of sent) {
      assert.equal(call.url.origin, API);
      assert.equal(call.method, 'POST');
      assert.equal(call.headers.get('authorization'), 'Bearer access-1');
    }
  });

  it('reaches every action the Worker exposes', () => {
    const exposed = [
      'cycle-comments:create', 'cycle-comments:edit', 'cycle-comments:delete', 'comment-reactions:add', 'comment-reactions:remove',
      'club-messages:create', 'club-messages:edit', 'club-messages:delete', 'club-message-reactions:add', 'club-message-reactions:remove',
      'club-cycles:set-game', 'club-cycles:undo', 'club-cycles:redo', 'club-settings:update', 'club-settings:reveal',
      'club-meetings:create', 'club-meetings:approve', 'club-meetings:add-option', 'club-meetings:remove-option', 'club-meetings:option-vote',
      'club-meetings:decide', 'club-meetings:update', 'club-meetings:cancel', 'club-meetings:complete', 'club-meetings:rsvp',
      'club-memberships:manage', 'club-memberships:join', 'club-memberships:redeem', 'notifications:read', 'notifications:unread',
      'reward-grants:acknowledge', 'goty-events:settings', 'goty-categories:winner',
    ];
    const reached = new Set(['club-settings:update', 'notifications:unread']);
    for (const route of Object.values(REALTIME_WRITE_RPCS)) {
      for (const thread_kind of ['cycle', 'meeting']) {
        for (const enabled of [true, false]) {
          const write = route({ thread_kind, enabled });
          if (write) reached.add(`${write.path}:${write.action}`);
        }
      }
    }
    assert.deepEqual([...reached].sort(), [...exposed].sort());
  });

  it('serves the routed RPC in the same PostgREST shape as a direct Neon call', async () => {
    const message = { id: MESSAGE, body: 'oi', author_id: USER };
    const routed = setup({}, () => ({ status: 200, statusText: 'OK', body: message }));
    const direct = setup({ cfApiBaseUrl: null }, () => ({ status: 200, statusText: 'OK', body: message }));
    const args = { thread_kind: 'cycle', thread_id: THREAD, message_body: 'oi', reply_to: null, mentions: [] };
    const viaWorker = await routed.db.rpc('post_thread_message' as 'thread_messages', args as never);
    const viaNeon = await direct.db.rpc('post_thread_message' as 'thread_messages', args as never);
    assert.deepEqual(viaWorker, viaNeon);
    assert.deepEqual(viaWorker, { success: true, error: null, data: message, count: null, status: 200, statusText: 'OK' });
    assert.equal(direct.sent[0].url.origin + direct.sent[0].url.pathname, `${POSTGREST}/rpc/post_thread_message`);
  });

  it('keeps the data layer unchanged: the real call sites go through the Worker', async () => {
    const { db, sent } = setup({}, call => {
      if (call.url.pathname.endsWith('/comment-reactions')) return { body: true };
      if (call.url.pathname.endsWith('/notifications')) return (call.body as { action: string }).action === 'read' ? { body: 2 } : { body: [{ id: N1 }] };
      if (call.url.pathname.endsWith('/club-settings')) return { body: [{ club_id: CLUB, secret_voting: true, vote_limit: 3 }] };
      return { body: { id: MESSAGE, undo_event_id: N2 } };
    });
    assert.deepEqual(await postThreadMessage(db, 'cycle', THREAD, 'oi', null, [USER]), { id: MESSAGE, undo_event_id: N2 });
    assert.equal(await setThreadReaction(db, 'cycle', MESSAGE, 'x', true), true);
    await deleteThreadMessage(db, 'meeting', MESSAGE);
    assert.deepEqual(await setScopedClubGame(db, { clubId: CLUB, gameId: 'g', mode: 'replace' as never }), { undoEventId: N2 });
    await undoCycleChange(db, N1);
    await createMeeting(db, CLUB, { title: ' ', mode: 'online', notes: '', startsAt: null, placeName: '', placeUrl: '' } as never);
    await decideMeeting(db, MEETING, { timeOption: N1, placeOption: null, startsAt: null, placeName: 'Bar', placeUrl: '' } as never);
    await setOptionVote(db, N1, false);
    await cancelMeeting(db, MEETING, ' ');
    await setRsvp(db, MEETING, null);
    await manageClubMember(db, CLUB, USER, 'leave' as never);
    assert.equal(await markNotificationsRead(db, [N1]), 2);
    await db.from('user_notifications').update({ read_at: null }).in('id', [N1, N2]);
    await acknowledgeRewardGrant(db, N1);
    await saveClubSettings(db, CLUB, { votes: 3, custom: null, days: 30, timezone: 'America/Sao_Paulo', invites: true, secret: true } as never, null);
    assert.deepEqual(sent.map(call => `${call.url.origin}${call.url.pathname}`), [
      `${API}/v1/realtime/writes/cycle-comments`,
      `${API}/v1/realtime/writes/comment-reactions`,
      `${API}/v1/realtime/writes/club-messages`,
      `${API}/v1/realtime/writes/club-cycles`,
      `${API}/v1/realtime/writes/club-cycles`,
      `${API}/v1/realtime/writes/club-meetings`,
      `${API}/v1/realtime/writes/club-meetings`,
      `${API}/v1/realtime/writes/club-meetings`,
      `${API}/v1/realtime/writes/club-meetings`,
      `${API}/v1/realtime/writes/club-meetings`,
      `${API}/v1/realtime/writes/club-memberships`,
      `${API}/v1/realtime/writes/notifications`,
      `${API}/v1/realtime/writes/notifications`,
      `${API}/v1/realtime/writes/reward-grants`,
      `${API}/v1/realtime/writes/club-settings`,
    ]);
    assert.deepEqual(sent[0].body, { action: 'create', args: { thread_id: THREAD, message_body: 'oi', reply_to: null, mentions: [USER] } });
    assert.deepEqual(sent[1].body, { action: 'add', args: { message_id: MESSAGE, reaction: 'x' } });
    assert.deepEqual(sent[12].body, { action: 'unread', args: { ids: [N1, N2] } });
    assert.deepEqual(sent[14].body, {
      action: 'update',
      args: { club_id: CLUB, changes: { vote_limit: 3, vote_limit_custom: null, cycle_days: 30, timezone: 'America/Sao_Paulo', member_invites: true, secret_voting: true } },
    });
  });

  it('returns the rows of a routed PATCH only when the caller asked for them, projected to its select', async () => {
    const row = { club_id: CLUB, secret_voting: true, vote_limit: 3 };
    const { db } = setup({}, () => ({ body: [row] }));
    const minimal = await db.from('club_settings').update({ secret_voting: true }).eq('club_id', CLUB);
    assert.deepEqual({ data: minimal.data, error: minimal.error, status: minimal.status }, { data: null, error: null, status: 204 });
    const selected = await db.from('club_settings').update({ secret_voting: true }).eq('club_id', CLUB).select('club_id');
    assert.deepEqual(selected.data, [{ club_id: CLUB }]);
    const single = await db.from('club_settings').update({ secret_voting: true }).eq('club_id', CLUB).select().single();
    assert.deepEqual(single.data, row);
  });

  it('passes PostgREST errors through and shapes Worker errors like PostgREST', async () => {
    let reply: Reply = { status: 400, body: { code: 'P0001', message: 'Mensagem vazia', details: null, hint: null } };
    const { db } = setup({}, () => reply);
    const refused = await db.rpc('post_thread_message' as 'thread_messages', { thread_kind: 'cycle', thread_id: THREAD, message_body: '' } as never);
    assert.equal(refused.status, 400);
    assert.deepEqual(refused.error, { code: 'P0001', message: 'Mensagem vazia', details: null, hint: null });
    assert.equal(refused.data, null);
    reply = { status: 503, body: { error: 'not_configured' } };
    const unavailable = await db.from('user_notifications').update({ read_at: null }).in('id', [N1]);
    assert.equal(unavailable.status, 503);
    assert.deepEqual(unavailable.error, { code: 'not_configured', message: 'not_configured', details: null, hint: null });
  });

  it('retries a routed write once after a 401 with a refreshed token', async () => {
    const { db, sent } = setup({}, call => (call.headers.get('authorization') === 'Bearer access-1' ? { status: 401, body: { error: 'unauthorized' } } : { body: 1 }));
    const { data, error } = await db.rpc('mark_notifications_read', {});
    assert.equal(error, null);
    assert.equal(data, 1);
    assert.deepEqual(
      sent.map(call => [call.url.origin, call.headers.get('authorization')]),
      [
        [API, 'Bearer access-1'],
        [API, 'Bearer access-2'],
      ],
    );
  });

  it('leaves non-realtime writes, other schemas and unmatched PATCHes on Neon', async () => {
    const { db, sent } = setup({}, () => ({ body: [] }));
    await db.rpc('set_thread_notification_level' as 'thread_messages', { thread_kind: 'cycle', thread_id: THREAD, level: null } as never);
    await db.from('club_settings').update({ art: null }).eq('club_id', CLUB).eq('vote_limit', 3);
    await db.from('user_notifications').update({ read_at: '2026-12-13T12:00:00Z' }).in('id', [N1]);
    await db.from('club_settings').select('*').eq('club_id', CLUB);
    await db.schema('private' as 'public').rpc('post_thread_message' as 'thread_messages', { thread_kind: 'cycle' } as never);
    await db.rpc('post_thread_message' as 'thread_messages', { thread_kind: 'other' } as never);
    await db.rpc('set_thread_reaction_outcome' as 'thread_messages', { thread_kind: 'cycle', enabled: true } as never);
    for (const call of sent) assert.equal(`${call.url.origin}${call.url.pathname}`.startsWith(POSTGREST), true, call.url.href);
  });

  it('writes straight to Neon when no cf-api URL is configured', async () => {
    const { db, sent } = setup({ cfApiBaseUrl: null }, () => ({ body: 1 }));
    await db.rpc('mark_notifications_read', {});
    assert.equal(`${sent[0].url.origin}${sent[0].url.pathname}`, `${POSTGREST}/rpc/mark_notifications_read`);
  });
});
