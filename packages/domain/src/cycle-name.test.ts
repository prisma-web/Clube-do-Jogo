import assert from 'node:assert/strict';
import test from 'node:test';
import { cycleGameName, cyclePeriod } from './cycle-name';

const cycle = (days: number, month = '2026-11') => ({
  month,
  started_at: '2026-11-03T03:00:00Z',
  ends_at: new Date(Date.parse('2026-11-03T03:00:00Z') + days * 86_400_000).toISOString(),
});

test('a month-long cycle is named after its month', () => {
  assert.equal(cycleGameName(cycle(30)), 'Jogo de novembro');
  assert.equal(cycleGameName(cycle(31, '2026-03')), 'Jogo de março');
  assert.equal(cycleGameName(cycle(30), { withYear: true }), 'Jogo de novembro de 2026');
});

test('periods with a common name use it', () => {
  assert.equal(cycleGameName(cycle(7)), 'Jogo da semana');
  assert.equal(cycleGameName(cycle(14)), 'Jogo da quinzena');
  assert.equal(cycleGameName(cycle(15)), 'Jogo da quinzena');
  assert.equal(cycleGameName(cycle(60)), 'Jogo do bimestre');
  assert.equal(cycleGameName(cycle(90)), 'Jogo do trimestre');
});

test('any other length is "Jogo da vez"', () => {
  assert.equal(cycleGameName(cycle(10)), 'Jogo da vez');
  assert.equal(cycleGameName(cycle(45)), 'Jogo da vez');
});

test('a cycle without dates is an old monthly one', () => {
  assert.equal(cyclePeriod(null, null), 'month');
  assert.equal(cycleGameName({ month: '2026-10' }), 'Jogo de outubro');
});

test('a timezone shift (daylight saving) does not change the period', () => {
  const start = '2026-10-01T03:00:00Z';
  const end = new Date(Date.parse(start) + 30 * 86_400_000 + 3_600_000).toISOString();
  assert.equal(cyclePeriod(start, end), 'month');
});
