import assert from 'node:assert/strict';
import test from 'node:test';
import type { DataSupabaseClient } from './supabase';
import { ApiError } from './api';
import {
  changeEmail,
  changePassword,
  fetchAccountExport,
  fetchBlockedPeople,
  fetchEnabledOAuthProviders,
  listOwnSessions,
  requestAccountDeletion,
} from './account';

type Result = { data?: unknown; error?: unknown };

function fakeTables(results: Record<string, Result>, calls: string[]) {
  return {
    from(table: string) {
      calls.push(table);
      const query = {
        select(columns: string) { calls.push(`select ${columns}`); return query; },
        eq(column: string, value: string) { calls.push(`eq ${column}=${value}`); return query; },
        in(column: string, values: string[]) { calls.push(`in ${column}=${values.join(',')}`); return query; },
        order(column: string) { calls.push(`order ${column}`); return query; },
        insert(row: unknown) { calls.push(`insert ${JSON.stringify(row)}`); return Promise.resolve({ data: null, error: results[table]?.error ?? null }); },
        then(resolve: (value: Result) => unknown) { return Promise.resolve({ data: results[table]?.data ?? null, error: results[table]?.error ?? null }).then(resolve); },
      };
      return query;
    },
  } as unknown as DataSupabaseClient;
}

test('listOwnSessions keeps well-formed rows and marks the current one', async () => {
  const supabase = {
    rpc: async (name: string) => {
      assert.equal(name, 'list_own_sessions');
      return {
        data: [
          { id: 'a', created_at: '2026-12-01T10:00:00Z', user_agent: 'okhttp/4', current: true },
          { id: 'b', created_at: '2026-12-02T10:00:00Z', user_agent: null },
          { created_at: 'no id' },
        ],
        error: null,
      };
    },
  } as unknown as DataSupabaseClient;
  assert.deepEqual(await listOwnSessions(supabase), [
    { id: 'a', created_at: '2026-12-01T10:00:00Z', user_agent: 'okhttp/4', current: true },
    { id: 'b', created_at: '2026-12-02T10:00:00Z', user_agent: null, current: false },
  ]);
});

test('fetchBlockedPeople reads only my blocks and keeps people without a profile', async () => {
  const calls: string[] = [];
  const supabase = fakeTables(
    {
      user_blocks: { data: [{ blocked_user_id: 'p1' }, { blocked_user_id: 'gone' }] },
      profiles: { data: [{ id: 'p1', name: 'Ana' }] },
    },
    calls,
  );
  assert.deepEqual(await fetchBlockedPeople(supabase, 'me'), [
    { id: 'p1', name: 'Ana' },
    { id: 'gone', name: null },
  ]);
  assert.deepEqual(calls, ['user_blocks', 'select blocked_user_id', 'eq user_id=me', 'profiles', 'select id,name', 'in id=p1,gone', 'order name']);
});

test('fetchBlockedPeople still lists everyone blocked when the names cannot be read', async () => {
  const supabase = fakeTables({ user_blocks: { data: [{ blocked_user_id: 'p1' }, { blocked_user_id: 'p2' }] }, profiles: { error: { message: 'boom' } } }, []);
  assert.deepEqual(await fetchBlockedPeople(supabase, 'me'), [
    { id: 'p1', name: null },
    { id: 'p2', name: null },
  ]);
});

test('fetchBlockedPeople skips the profile read when nobody is blocked', async () => {
  const calls: string[] = [];
  assert.deepEqual(await fetchBlockedPeople(fakeTables({ user_blocks: { data: [] } }, calls), 'me'), []);
  assert.equal(calls.includes('profiles'), false);
});

test('requestAccountDeletion reports a repeated request without failing', async () => {
  const calls: string[] = [];
  assert.equal(await requestAccountDeletion(fakeTables({}, calls), 'me'), 'requested');
  assert.deepEqual(calls, ['account_deletion_requests', 'insert {"user_id":"me"}']);
  assert.equal(await requestAccountDeletion(fakeTables({ account_deletion_requests: { error: { code: '23505' } } }, []), 'me'), 'already-requested');
  await assert.rejects(requestAccountDeletion(fakeTables({ account_deletion_requests: { error: { code: '42501' } } }, []), 'me'));
});

test('credential changes ask for reauthentication instead of failing', async () => {
  const sent: unknown[] = [];
  const auth = (error: unknown) =>
    ({
      auth: {
        updateUser: async (attributes: unknown, options?: unknown) => {
          sent.push([attributes, options]);
          return { data: {}, error };
        },
      },
    }) as unknown as DataSupabaseClient;
  assert.equal(await changePassword(auth(null), 'a-long-password', '123456'), 'done');
  assert.equal(await changePassword(auth({ code: 'reauthentication_needed' }), 'a-long-password'), 'reauthentication-needed');
  await assert.rejects(changePassword(auth({ code: 'weak_password' }), 'short'));
  assert.equal(await changeEmail(auth(null), 'novo@exemplo.com', 'https://site/auth/callback'), 'done');
  assert.deepEqual(sent, [
    [{ password: 'a-long-password', nonce: '123456' }, undefined],
    [{ password: 'a-long-password' }, undefined],
    [{ password: 'short' }, undefined],
    [{ email: 'novo@exemplo.com' }, { emailRedirectTo: 'https://site/auth/callback' }],
  ]);
});

test('fetchAccountExport calls the export route and surfaces the server message', async () => {
  const paths: string[] = [];
  const ok = { request: async (path: string) => { paths.push(path); return Response.json({ account: { id: 'me' } }); } };
  assert.deepEqual(await fetchAccountExport(ok), { account: { id: 'me' } });
  assert.deepEqual(paths, ['/api/account/export']);
  const big = { request: async () => Response.json({ error: 'Exportação extensa: solicite uma exportação assistida.' }, { status: 413 }) };
  await assert.rejects(fetchAccountExport(big), (error: unknown) => error instanceof ApiError && error.code === '413' && /extensa/.test(error.message));
});

test('fetchEnabledOAuthProviders reads the auth settings', async () => {
  const seen: Array<[string, unknown]> = [];
  const request = (async (url: string, init?: RequestInit) => {
    seen.push([url, init?.headers]);
    return Response.json({ external: { google: true, discord: false, email: true } });
  }) as typeof fetch;
  assert.deepEqual(await fetchEnabledOAuthProviders({ url: 'https://x.supabase.co', key: 'anon' }, request), ['google']);
  assert.deepEqual(seen, [['https://x.supabase.co/auth/v1/settings', { apikey: 'anon' }]]);
  const down = (async () => new Response('nope', { status: 500 })) as typeof fetch;
  assert.deepEqual(await fetchEnabledOAuthProviders({ url: 'https://x', key: 'k' }, down), []);
});
