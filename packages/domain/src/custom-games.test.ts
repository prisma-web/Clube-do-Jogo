import assert from 'node:assert/strict';
import test from 'node:test';
import { canEditCustomGame, customGameErrorMessage, customGameFields, customGameYearInput, matchesSearch, withCustomGames } from './custom-games';
import { customGameLabels } from './labels';

test('custom game fields trim, parse the year and refuse a missing name or a year out of range', () => {
  assert.deepEqual(customGameFields({ title: '  Outer Wilds ', year: '2019', platform: ' PC ', description: '' }), {
    input: { title: 'Outer Wilds', year: 2019, platform: 'PC', description: null },
    problem: null,
  });
  assert.deepEqual(customGameFields({ title: 'Jogo', year: '', platform: '', description: ' Curto ' }).input, { title: 'Jogo', year: null, platform: null, description: 'Curto' });
  assert.deepEqual(customGameFields({ title: '   ', year: '2019', platform: '', description: '' }), { input: null, problem: customGameLabels.nameRequired });
  assert.deepEqual(customGameFields({ title: 'Jogo', year: '1949', platform: '', description: '' }), { input: null, problem: customGameLabels.yearRange });
  assert.deepEqual(customGameFields({ title: 'Jogo', year: '2101', platform: '', description: '' }), { input: null, problem: customGameLabels.yearRange });
  assert.equal(customGameYearInput('20a19x5'), '2019');
});

test('a custom game is editable by its author or a club admin, never once merged', () => {
  const game = { custom_club_id: 'c1', merged_into: null, created_by: 'u1' };
  assert.equal(canEditCustomGame(game, { role: 'member' }, 'u1'), true);
  assert.equal(canEditCustomGame(game, { role: 'member' }, 'u2'), false);
  assert.equal(canEditCustomGame(game, { role: 'admin' }, 'u2'), true);
  assert.equal(canEditCustomGame(game, { role: 'owner' }, 'u2'), true);
  assert.equal(canEditCustomGame({ ...game, merged_into: 'g9' }, { role: 'owner' }, 'u1'), false);
  assert.equal(canEditCustomGame(game, null, 'u1'), false);
  assert.equal(canEditCustomGame({ custom_club_id: null, merged_into: null, created_by: 'u1' }, { role: 'owner' }, 'u1'), false);
});

test('custom game errors read the server codes', () => {
  assert.equal(customGameErrorMessage({ message: 'new row violates check constraint games_custom_fields' }), 'A capa ficou grande demais ou em formato inválido. Escolha outra imagem.');
  assert.equal(customGameErrorMessage({ message: 'custom_game_in_use', hint: 'O jogo já tem votos.' }), 'O jogo já tem votos.');
  assert.equal(customGameErrorMessage({ message: 'custom_game_edit_denied' }), 'Só quem adicionou o jogo ou um administrador do clube pode alterá-lo.');
  assert.equal(customGameErrorMessage({ message: 'something_else' }, customGameLabels.deleteFailed), customGameLabels.deleteFailed);
  assert.equal(customGameErrorMessage(new Error('Sem conexão')), 'Sem conexão');
});

test('custom games come first in search and are not repeated', () => {
  const merged = withCustomGames([{ id: 'c', title: 'Meu Jogo' }], [{ id: 'a', title: 'Alpha' }, { id: 'c', title: 'Meu Jogo' }]);
  assert.deepEqual(merged.map((game) => game.id), ['c', 'a']);
  assert.equal(matchesSearch({ title: 'Ação Total' }, 'AÇÃO'), true);
});
