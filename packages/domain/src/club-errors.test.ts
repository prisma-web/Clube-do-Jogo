import assert from 'node:assert/strict';
import test from 'node:test';
import { clubErrorMessage, isVoteLimitError } from './club-errors';
import { UserFacingError } from './user-errors';

test('club errors: known server messages, stable hints and fallbacks', () => {
  assert.equal(clubErrorMessage({ message: 'daily club limit reached' }), 'Você atingiu o limite de clubes criados hoje. Tente novamente amanhã.');
  assert.equal(clubErrorMessage({ message: 'owner required' }), 'Apenas administradores do clube podem fazer isso.');
  assert.equal(clubErrorMessage({ message: 'invite_expired', hint: 'Este convite expirou.' }), 'Este convite expirou.');
  assert.equal(clubErrorMessage(new UserFacingError('Já tratado.')), 'Já tratado.');
  assert.equal(clubErrorMessage({ message: 'weird' }, 'Falhou.'), 'Falhou.');
  assert.equal(isVoteLimitError({ message: 'vote_limit_reached' }), true);
  assert.equal(isVoteLimitError({ message: 'other' }), false);
});

test('club errors turn server refusals into member copy', () => {
  assert.equal(isVoteLimitError(new Error('timeout')), false);
  assert.match(clubErrorMessage({ message: 'vote_limit_reached' }), /todos os seus votos “Jogaria”/);
  assert.equal(clubErrorMessage({ message: 'admin required' }), 'Apenas administradores do clube podem fazer isso.');
  assert.equal(clubErrorMessage({ message: 'some_rule_name', hint: 'Explicação do servidor.' }), 'Explicação do servidor.');
  assert.equal(clubErrorMessage(new UserFacingError('Mensagem pronta.')), 'Mensagem pronta.');
});
