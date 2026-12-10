import assert from 'node:assert/strict';
import test from 'node:test';
import { CLUB_SETTINGS_DEFAULTS, errorLabels, OFFLINE_MESSAGE } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from './supabase';
import {
  ClubRpcError,
  callRpc,
  createInvite,
  createMeeting,
  decideMeeting,
  fileClubReport,
  inviteUrl,
  readClubAppearance,
  readBillingProducts,
  startPremiumCheckout,
  readClubModeration,
  redeemInvite,
  saveClubSettings,
  setRsvp,
} from './index';

type Call = { name: string; args?: Record<string, unknown> };

function rpcClient(result: { data?: unknown; error?: unknown }, calls: Call[] = []) {
  return {
    rpc: async (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data: result.data ?? null, error: result.error ?? null };
    },
  } as unknown as DataSupabaseClient;
}

test('club RPC errors: stable keys use the server hint, forbidden is explained, offline is named', async () => {
  const fail = (error: unknown) => callRpc(rpcClient({ error }), 'x', {}, 'Falhou.').then(() => assert.fail('should throw'), (e: unknown) => e as ClubRpcError);
  const stable = await fail({ code: 'P0001', message: 'invite_expired', hint: 'Este convite expirou.' });
  assert.equal(stable.message, 'Este convite expirou.');
  assert.equal(stable.key, 'invite_expired');
  assert.equal((await fail({ code: '42501', message: 'action not permitted' })).message, 'Apenas administradores do clube podem fazer isso.');
  assert.equal((await fail({ code: '42501', message: 'membership required' })).message, 'Você não participa deste clube, ou este item não existe mais.');
  assert.equal((await fail({ code: '42501', message: 'nope' })).message, errorLabels.forbidden);
  assert.equal((await fail({ message: 'Network request failed' })).message, OFFLINE_MESSAGE);
  assert.equal((await fail({ message: 'boom' })).message, 'Falhou.');
});

test('invites: create sends the chosen limits; an empty redeem is "not found"', async () => {
  const calls: Call[] = [];
  await createInvite(rpcClient({ data: { id: 'i' } }, calls), 'club', { expiresIn: 3600, maxUses: null, withCode: true });
  assert.deepEqual(calls, [{ name: 'create_club_invite', args: { target_club: 'club', expires_in: 3600, max_uses: null, with_code: true } }]);
  await assert.rejects(redeemInvite(rpcClient({ data: null }), 'K7QXM2PA'), (error: unknown) => error instanceof ClubRpcError && error.key === 'invite_not_found');
  assert.equal(inviteUrl('https://site.test/', { path: '/convite/abc', token: 'abc' }), 'https://site.test/convite/abc');
  assert.equal(inviteUrl('https://site.test', { path: '', token: 'tok' }), 'https://site.test/convite/tok');
});

test('meetings: blanks become null, decisions send either an option or free values', async () => {
  const calls: Call[] = [];
  const client = rpcClient({ data: {} }, calls);
  await createMeeting(client, 'club', { title: ' ', mode: 'online', notes: '', startsAt: null, placeName: 'Discord', placeUrl: '  ' });
  await decideMeeting(client, 'm', { timeOption: 't', placeOption: null, startsAt: 'ignored', placeName: 'Bar', placeUrl: '' });
  await setRsvp(client, 'm', 'maybe', '  ');
  assert.deepEqual(calls, [
    { name: 'create_club_meeting', args: { target_club: 'club', meeting_title: null, meeting_mode: 'online', meeting_notes: null, meeting_starts_at: null, place_name: 'Discord', place_url: null } },
    { name: 'decide_club_meeting', args: { target_meeting: 'm', time_option: 't', place_option: null, meeting_starts_at: null, place_name: 'Bar', place_url: null } },
    { name: 'set_meeting_rsvp', args: { target_meeting: 'm', rsvp_status: 'maybe', rsvp_reason: null } },
  ]);
});

function tableClient(rows: Record<string, unknown[]>, writes: Array<{ table: string; op: string; payload?: unknown; filters: unknown[] }>) {
  return {
    from(table: string) {
      const filters: unknown[] = [];
      let op = 'select';
      let payload: unknown;
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (filters.push([column, value]), query),
        in: (column: string, value: unknown) => (filters.push([column, value]), query),
        order: () => query,
        limit: () => query,
        update: (value: unknown) => ((op = 'update'), (payload = value), query),
        insert: (value: unknown) => ((op = 'insert'), (payload = value), query),
        then: (resolve: (value: unknown) => void) => {
          writes.push({ table, op, payload, filters });
          resolve({ data: rows[table] ?? [], error: null });
        },
      };
      return query;
    },
  } as unknown as DataSupabaseClient;
}

test('settings save scopes the update to the club and keeps secret voting unless changed', async () => {
  const writes: Array<{ table: string; op: string; payload?: unknown; filters: unknown[] }> = [];
  await saveClubSettings(tableClient({}, writes), 'club', { ...CLUB_SETTINGS_DEFAULTS, days: 21 }, CLUB_SETTINGS_DEFAULTS);
  assert.deepEqual(writes, [{
    table: 'club_settings',
    op: 'update',
    payload: { vote_limit: 3, vote_limit_custom: false, cycle_days: 21, timezone: 'America/Fortaleza', member_invites: true },
    filters: [['club_id', 'club']],
  }]);
});

test('reports: the reporter is the caller; members never read the audit history', async () => {
  const writes: Array<{ table: string; op: string; payload?: unknown; filters: unknown[] }> = [];
  const client = tableClient({ club_reports: [{ id: 'r' }], club_memberships: [{ user_id: 'u' }], profiles: [{ id: 'u', name: 'U' }] }, writes);
  await fileClubReport(client, { clubId: 'club', reporterId: 'me', targetUserId: '', reason: 'spam!' });
  assert.deepEqual(writes[0].payload, { club_id: 'club', reporter_id: 'me', target_user_id: null, reason: 'spam!' });
  const data = await readClubModeration(client, 'club', false);
  assert.deepEqual(data.events, []);
  assert.equal(writes.some(write => write.table === 'club_audit_events'), false);
  assert.deepEqual(data.members, [{ id: 'u', name: 'U' }]);
});

test('club appearance: art, picture version and the stored photo', async () => {
  const client = tableClient({
    club_settings: [{ club_id: 'a', art: 3, picture_updated_at: 'v1' }, { club_id: 'b', art: null, picture_updated_at: null }],
    club_pictures: [{ club_id: 'a', image_url: null, image_data_url: 'data:x', crop: { x: 0.1, y: 0.2, zoom: 1.5 } }],
  }, []);
  const looks = await readClubAppearance(client, ['a', 'b']);
  assert.equal(looks.a.art, 3);
  assert.equal(looks.a.picture?.url, 'data:x');
  assert.deepEqual(looks.b, { art: null, pictureVersion: null, picture: null });
  assert.deepEqual(await readClubAppearance(client, []), {});
});

test('billing: products and checkout go through the API transport with the request id', async () => {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  const api = {
    request: async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      if (path === '/api/billing/products') return new Response(JSON.stringify({ enabled: false, themes: { priceCents: 300, currency: 'BRL' }, premium: [] }));
      return new Response(JSON.stringify({ error: 'Compras ainda não estão disponíveis.' }), { status: 503 });
    },
  };
  const products = await readBillingProducts(api);
  assert.equal(products.enabled, false);
  await assert.rejects(
    startPremiumCheckout(api, { clubId: 'club', product: 'premium', months: 3, requestId: 'req' }),
    /Compras ainda não estão disponíveis/,
  );
  assert.equal(calls[1].init?.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { clubId: 'club', product: 'premium', months: 3, requestId: 'req' });
});
