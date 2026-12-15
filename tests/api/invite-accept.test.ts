import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inviteAcceptFailure } from '../../apps/web/src/lib/invite-accept';

const RETRY = 'Não foi possível entrar no clube agora. Tente de novo em instantes.';

test('a refused or unavailable backend asks the member to retry instead of blaming the invite', () => {
  for (const status of [0, 429, 500, 502, 503]) {
    assert.deepEqual(inviteAcceptFailure(status, 'upstream'), { status: 503, error: RETRY }, String(status));
  }
});

test('an expired session asks the member to sign in again', () => {
  assert.deepEqual(inviteAcceptFailure(401, 'JWT expired'), { status: 401, error: 'Entre na sua conta.' });
});

test('invite rules keep their own messages with 409', () => {
  assert.deepEqual(inviteAcceptFailure(400, 'invalid invite'), { status: 409, error: 'Este convite expirou ou foi revogado. Peça um novo link.' });
  assert.deepEqual(inviteAcceptFailure(400, 'member limit reached'), {
    status: 409,
    error: 'O clube atingiu o limite de membros. Peça a um administrador para liberar uma vaga.',
  });
  assert.deepEqual(inviteAcceptFailure(403, 'membership blocked'), {
    status: 409,
    error: 'Sua participação neste clube foi bloqueada por um administrador.',
  });
});
