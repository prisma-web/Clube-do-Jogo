import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDayHeading, formatRelative } from './when';

const now = new Date(2026, 11, 10, 15, 0);

test('tempo relativo: minutos, horas, ontem, dias e data curta', () => {
  assert.equal(formatRelative(new Date(2026, 11, 10, 14, 59, 30), now), 'agora');
  assert.equal(formatRelative(new Date(2026, 11, 10, 14, 35), now), 'há 25 min');
  assert.equal(formatRelative(new Date(2026, 11, 10, 9, 0), now), 'há 6 h');
  assert.equal(formatRelative(new Date(2026, 11, 9, 22, 0), now), 'ontem');
  assert.equal(formatRelative(new Date(2026, 11, 6, 12, 0), now), 'há 4 dias');
  assert.equal(formatRelative(new Date(2026, 10, 2, 12, 0), now), '2 de nov');
  assert.equal(formatRelative(new Date(2025, 10, 2, 12, 0), now), '2 de nov de 2025');
});

test('cabeçalho do dia na conversa', () => {
  assert.equal(formatDayHeading(new Date(2026, 11, 10, 8, 0), now), 'Hoje');
  assert.equal(formatDayHeading(new Date(2026, 11, 9, 23, 0), now), 'Ontem');
  assert.equal(formatDayHeading(new Date(2026, 11, 11, 1, 0), now), 'Amanhã');
  assert.equal(formatDayHeading(new Date(2026, 10, 2, 12, 0), now), '2 de novembro');
  assert.equal(formatDayHeading(new Date(2025, 10, 2, 12, 0), now), '2 de novembro de 2025');
});
