import assert from 'node:assert/strict';
import test from 'node:test';
import { composeDateTime, dateTimeFieldError, formatClockMinutes, formatEventDistance, formatRemaining, fromLocalInputValue, parseClockTime, toLocalInputValue } from './when';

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
  assert.equal(formatClockMinutes(parseClockTime('7:5')!), '07:05', 'one-digit minutes are minutes, not tens');
  assert.equal(formatClockMinutes(parseClockTime('19.3')!), '19:03');
  assert.equal(formatClockMinutes(parseClockTime('7h30min')!), '07:30');
  assert.equal(parseClockTime('7min'), null, 'minutes alone are not a time of day');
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
