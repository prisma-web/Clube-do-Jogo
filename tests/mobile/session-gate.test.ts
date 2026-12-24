import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sessionGate, type GateInput } from '../../apps/mobile/src/boot/session-gate';

const at = (input: Partial<GateInput>) => sessionGate({ path: '/inicio', ready: true, signedIn: false, mfaPending: false, sessionUnavailable: false, dev: false, ...input });

test('a session the server could not confirm offers another try, never the login', () => {
  for (const path of ['/inicio', '/clubes', '/c/clube', '/convite/token', '/jogos/hades', '/perfil/ana']) assert.equal(at({ path, sessionUnavailable: true }), 'retry');
  assert.equal(at({ path: '/inicio' }), 'login');
});

test('public screens stay open whatever happened to the session', () => {
  for (const path of ['/convite/token', '/jogos/hades', '/perfil/ana']) assert.equal(at({ path }), 'open');
  for (const path of ['/entrar', '/recuperar-senha', '/auth/callback', '/legal/termos', '/suporte']) {
    assert.equal(at({ path }), 'open');
    assert.equal(at({ path, sessionUnavailable: true }), 'open');
  }
  assert.equal(at({ path: '/dev/ui' }), 'login');
  assert.equal(at({ path: '/dev/ui', dev: true }), 'open');
});

test('nothing moves before the session is settled', () => {
  assert.equal(at({ ready: false, sessionUnavailable: true }), 'open');
  assert.equal(at({ ready: false, path: '/clubes', signedIn: true }), 'open');
});

test('a signed-in member leaves the login and a pending second step goes to it', () => {
  assert.equal(at({ path: '/entrar', signedIn: true }), 'home');
  assert.equal(at({ path: '/entrar', signedIn: true, ready: false }), 'home');
  assert.equal(at({ path: '/clubes', signedIn: true }), 'open');
  assert.equal(at({ path: '/clubes', mfaPending: true }), 'verify');
  assert.equal(at({ path: '/verificar', mfaPending: true }), 'open');
});
