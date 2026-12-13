import assert from 'node:assert/strict';
import test from 'node:test';
import { createSupabaseDataPort, type DataPort, type DataSupabaseClient } from '@clube-do-jogo/data';
import { account, portOf, reader, type ClientSession } from '../src/session';

const accountClient = { name: 'account' } as unknown as DataSupabaseClient;
const club = { name: 'club' } as unknown as DataSupabaseClient;
const fallback = { supabase: () => accountClient, clubSupabase: (clubId: string) => (clubId === 'c1' ? club : null) };

test('a session with its own data port hands it out per club and supplies account/reader databases', () => {
  const asked: Array<string | null> = [];
  const database = { name: 'custom-db' } as unknown as DataSupabaseClient;
  const port = { auth: {}, realtime: {}, database } as unknown as DataPort;
  const session = {
    ...fallback,
    ready: true,
    userId: 'ana',
    isDemo: false,
    sessionEpoch: 1,
    supabase: () => null,
    clubSupabase: () => null,
    dataPort: (clubId: string | null) => (asked.push(clubId), port),
  } as unknown as ClientSession;
  assert.equal(portOf(session, 'c1'), port);
  assert.equal(portOf(session), port);
  assert.equal(account(session), database);
  assert.equal(reader(session), database);
  assert.deepEqual(asked, ['c1', null, null, null]);
});

test('a session without a data port falls back to the Supabase adapter of its clients', () => {
  assert.equal(portOf(fallback), createSupabaseDataPort(accountClient));
  assert.equal(portOf(fallback, 'c1'), createSupabaseDataPort(club));
  assert.equal(portOf(fallback, 'c2'), null);
  assert.equal(portOf({ supabase: () => null, clubSupabase: () => null }), null);
});
