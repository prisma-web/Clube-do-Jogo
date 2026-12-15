import assert from 'node:assert/strict';
import test from 'node:test';
import type { DataPort } from '@clube-do-jogo/data';
import { account, reader, type ClientSession } from '../src/session';

function sessionWith(overrides: Partial<ClientSession>): ClientSession {
  return { ready: true, userId: 'ana', isDemo: false, sessionEpoch: 1, dataPort: () => null, ...overrides } as ClientSession;
}

test('account and reader databases come from the account scope of the session data port', () => {
  const asked: Array<string | null> = [];
  const port = { auth: {}, realtime: {}, database: {} } as unknown as DataPort;
  const session = sessionWith({ dataPort: (clubId) => (asked.push(clubId), port) });
  assert.equal(account(session), port.database);
  assert.equal(reader(session), port.database);
  assert.deepEqual(asked, [null, null]);
});

test('a visitor may read but has no account database, and nobody has one without a port', () => {
  const port = { database: {} } as unknown as DataPort;
  assert.equal(reader(sessionWith({ userId: null, dataPort: () => port })), port.database);
  assert.throws(() => account(sessionWith({ userId: null, dataPort: () => port })), /Entre na sua conta/);
  assert.throws(() => account(sessionWith({})), /Entre na sua conta/);
  assert.throws(() => reader(sessionWith({}), 'Entre para continuar.'), /Entre para continuar/);
});
