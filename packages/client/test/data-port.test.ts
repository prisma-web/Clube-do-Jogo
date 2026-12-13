import assert from 'node:assert/strict';
import test from 'node:test';
import { createSupabaseDataPort, type DataPort, type DataSupabaseClient } from '@clube-do-jogo/data';
import { portOf } from '../src/session';

const account = { name: 'account' } as unknown as DataSupabaseClient;
const club = { name: 'club' } as unknown as DataSupabaseClient;
const fallback = { supabase: () => account, clubSupabase: (clubId: string) => (clubId === 'c1' ? club : null) };

test('a session with its own data port hands it out per club', () => {
  const asked: Array<string | null> = [];
  const port = { auth: {}, realtime: {}, database: {} } as unknown as DataPort;
  const session = { ...fallback, dataPort: (clubId: string | null) => (asked.push(clubId), port) };
  assert.equal(portOf(session, 'c1'), port);
  assert.equal(portOf(session), port);
  assert.deepEqual(asked, ['c1', null]);
});

test('a session without a data port falls back to the Supabase adapter of its clients', () => {
  assert.equal(portOf(fallback), createSupabaseDataPort(account));
  assert.equal(portOf(fallback, 'c1'), createSupabaseDataPort(club));
  assert.equal(portOf(fallback, 'c2'), null);
  assert.equal(portOf({ supabase: () => null, clubSupabase: () => null }), null);
});
