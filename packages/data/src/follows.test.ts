import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import type { DataSupabaseClient } from './supabase';
import { fetchAccountPreferences } from './account-preferences';
import { fetchFollowGraph, fetchFollowRequests, saveFollow } from './follows';

function server(routes: Record<string, { status?: number; body: unknown }>): DataSupabaseClient {
  return createClient('http://local.test', 'key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const path = new URL(String(input)).pathname.replace('/rest/v1/', '');
        const route = routes[path];
        assert.ok(route, `unexpected request: ${path}`);
        return new Response(JSON.stringify(route.body), { status: route.status ?? 200, headers: { 'content-type': 'application/json' } });
      },
    },
  }) as unknown as DataSupabaseClient;
}

const follows = { body: [{ follower_id: 'me', followee_id: 'ana' }, { follower_id: 'bia', followee_id: 'me' }] };

test('following a locked profile comes back as a request', async () => {
  assert.equal(await saveFollow(server({ 'rpc/follow_user': { body: true } }), 'ana', true), 'following');
  assert.equal(await saveFollow(server({ 'rpc/follow_user': { body: false } }), 'ana', true), 'requested');
  assert.equal(await saveFollow(server({ 'rpc/unfollow_user': { body: false } }), 'ana', false), null);
});

test('who I follow, who follows me and whom I asked', async () => {
  const graph = await fetchFollowGraph(server({ user_follows: follows, follow_requests: { body: [{ target_id: 'caio' }] } }), 'me');
  assert.deepEqual(graph, { following: ['ana'], followers: ['bia'], requested: ['caio'] });
});

test('a server without follow requests has none, and any other failure is reported', async () => {
  const noTable = { status: 404, body: { code: 'PGRST205', message: 'no table' } };
  const noFunction = { status: 404, body: { code: 'PGRST202', message: 'no function' } };
  assert.deepEqual((await fetchFollowGraph(server({ user_follows: follows, follow_requests: noTable }), 'me')).requested, []);
  assert.deepEqual(await fetchFollowRequests(server({ 'rpc/my_follow_requests': noFunction })), []);
  const denied = { status: 403, body: { code: '42501', message: 'denied' } };
  await assert.rejects(fetchFollowRequests(server({ 'rpc/my_follow_requests': denied })), { code: '42501' });
});

test('the profile can only be locked where the server knows the lock', async () => {
  const row = { user_id: 'me', library_visibility: 'club_members', diary_visibility: 'followers', push_enabled: false };
  const read = (body: unknown) => fetchAccountPreferences(server({ account_preferences: { body } }), 'me');
  assert.deepEqual(await read([row]), { library_visibility: 'club_members', diary_visibility: 'followers', push_enabled: false, profile_locked: false, can_lock_profile: false });
  assert.equal((await read([{ ...row, profile_locked: true }])).profile_locked, true);
  assert.equal((await read([])).diary_visibility, 'public', 'a person who never saved a preference has the product default');
});
