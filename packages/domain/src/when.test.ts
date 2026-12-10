import assert from 'node:assert/strict';
import test from 'node:test';
import { composeDateTime, formatDayHeading, formatRelative, dateTimeFieldError, formatClockMinutes, formatEventDistance, formatRemaining, fromLocalInputValue, parseClockTime, toLocalInputValue } from './when';

test('typed clock times', () => {
  assert.equal(parseClockTime('19:30'), 19 * 60 + 30);
  assert.equal(parseClockTime('1930'), 19 * 60 + 30);
  assert.equal(parseClockTime('7h'), 7 * 60);
  assert.equal(parseClockTime('7h05'), 7 * 60 + 5);
  assert.equal(parseClockTime('930'), 9 * 60 + 30);
  assert.equal(parseClockTime('24:00'), null);
  assert.equal(parseClockTime('12:60'), null);
  assert.equal(parseClockTime(''), null);
  assert.equal(parseClockTime('abc'), null);
  assert.equal(formatClockMinutes(9 * 60 + 5), '09:05');
});

test('remaining time and distances', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  assert.equal(formatRemaining('2026-12-10T12:00:30Z', now), '1 min');
  assert.equal(formatRemaining('2026-12-10T11:00:00Z', now), null);
  assert.equal(formatRemaining('2026-12-13T12:00:00Z', now), '3 dias');
  const local = new Date(2026, 11, 10, 12);
  assert.equal(formatEventDistance(new Date(2026, 11, 11, 9), local), 'amanhã');
  assert.equal(formatEventDistance(new Date(2026, 11, 14, 9), local), 'em 4 dias');
});

test('local date-time values round trip', () => {
  const value = toLocalInputValue(new Date(2026, 11, 24, 19, 30));
  assert.equal(value, '2026-12-24T19:30');
  assert.equal(fromLocalInputValue(value), new Date(2026, 11, 24, 19, 30).toISOString());
  assert.equal(fromLocalInputValue(''), null);
  assert.equal(toLocalInputValue(null), '');
});

test('date and time field: composes the local value and names what is missing', () => {
  assert.equal(composeDateTime('2026-12-20', '19h'), '2026-12-20T19:00');
  assert.equal(composeDateTime('2026-12-20', '25:00'), '');
  assert.equal(composeDateTime('', '19:30'), '');
  assert.equal(dateTimeFieldError('2026-12-20', '19:30'), '');
  assert.equal(dateTimeFieldError('2026-12-20', 'abc'), 'Use o formato 19:30.');
  assert.equal(dateTimeFieldError('2026-12-20', ''), 'Informe a hora.');
  assert.equal(dateTimeFieldError('', '19:30'), 'Escolha a data.');
  assert.equal(dateTimeFieldError('', ''), '');
  assert.equal(dateTimeFieldError('', '', { required: true }), 'Escolha a data e a hora.');
  assert.equal(dateTimeFieldError('2026-12-20', '19:30', { min: '2026-12-21T00:00' }), 'Escolha um horário no futuro.');
});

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
