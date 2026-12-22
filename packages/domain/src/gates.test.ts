import assert from 'node:assert/strict';
import test from 'node:test';
import { nextAutoModalHolder, pageAllowsGates, type AutoModal } from './gates';

const wanting = (...modals: AutoModal[]) => new Set(modals);

test('one automatic modal at a time, rewards first and the voting deck last', () => {
  assert.equal(nextAutoModalHolder(null, wanting()), null);
  assert.equal(nextAutoModalHolder(null, wanting('voting-deck', 'app-update', 'product-update', 'reward')), 'reward');
  assert.equal(nextAutoModalHolder(null, wanting('voting-deck', 'app-update', 'product-update')), 'product-update');
  assert.equal(nextAutoModalHolder(null, wanting('voting-deck', 'app-update')), 'app-update');
  assert.equal(nextAutoModalHolder(null, wanting('voting-deck')), 'voting-deck');
});

test('the one on screen keeps its turn until it stops asking for it', () => {
  assert.equal(nextAutoModalHolder('voting-deck', wanting('voting-deck', 'reward')), 'voting-deck');
  assert.equal(nextAutoModalHolder('voting-deck', wanting('reward')), 'reward');
  assert.equal(nextAutoModalHolder('reward', wanting()), null);
});

test('sign-in, verification, invite, legal and support pages stay free of automatic modals', () => {
  for (const path of ['/entrar', '/recuperar-senha', '/verificar', '/auth/callback', '/convite/abc', '/legal/termos', '/suporte', '/dev/ui'])
    assert.equal(pageAllowsGates(path), false, path);
  for (const path of ['/inicio', '/clube', '/jogos/1', '/conta', '/novidades', '/perfil/abc'])
    assert.equal(pageAllowsGates(path), true, path);
});
