import assert from 'node:assert/strict';
import test from 'node:test';
import { achievementCandidate, achievementOf, REVEAL_PACK_PROTOTYPE, unreadIncreased } from './micro-interactions';
import { actionForm } from './registros';

const form = (action: Parameters<typeof actionForm>[0], latest: Parameters<typeof actionForm>[1]['latest'] = null) =>
  actionForm(action, { latest, newId: 'novo', today: '2026-12-13', visibility: 'public' });

const registro = (status: 'playing' | 'finished') => ({
  id: 'r1', user_id: 'u1', game_id: 'g1', status_after: status, played_on: '2026-12-01', started_on: '2026-11-01', started_precision: 'day' as const,
  ended_precision: null, rating: null, rating_details: null, liked: false, review: null, spoiler: false, platform: null, visibility: 'public' as const,
  created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
});

test('“Já joguei” é sempre candidato a conquista', () => {
  assert.equal(achievementCandidate(form('add')), 'played');
});

test('terminar um jogo em andamento só conta para o jogo do clube', () => {
  const finishing = form('finish', registro('playing'));
  assert.equal(achievementCandidate(finishing), 'finished');
  assert.equal(achievementOf('finished', true), 'club');
  assert.equal(achievementOf('finished', false), null);
  assert.equal(achievementOf('played', false), 'played');
});

test('largar, dar nota e reeditar um jogo terminado não comemoram', () => {
  assert.equal(achievementCandidate(form('drop', registro('playing'))), null);
  assert.equal(achievementCandidate(form('rate')), null);
  assert.equal(achievementCandidate(form('complete', registro('finished'))), null);
});

test('o ponto de exclamação só pula quando as não lidas aumentam depois de conhecidas', () => {
  assert.equal(unreadIncreased(null, 3), false);
  assert.equal(unreadIncreased(2, 3), true);
  assert.equal(unreadIncreased(3, 3), false);
  assert.equal(unreadIncreased(3, 0), false);
});

test('o protótipo do pacote de votos está desligado', () => {
  assert.equal(REVEAL_PACK_PROTOTYPE, false);
});
