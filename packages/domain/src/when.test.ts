import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { composeDateTime, dateTimeFieldError, formatClockMinutes, formatEventDistance, formatRemaining, fromLocalInputValue, parseClockTime, toLocalInputValue } from './when';

const whenModule = fileURLToPath(new URL('./when.ts', import.meta.url));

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
  assert.equal(parseClockTime('7:5'), null);
  assert.equal(parseClockTime('7:'), null);
  assert.equal(parseClockTime('19:3'), null);
  assert.equal(parseClockTime('7h5'), null);
  assert.equal(parseClockTime('7:05'), 7 * 60 + 5);
  assert.equal(parseClockTime('19.30'), 19 * 60 + 30);
  assert.equal(parseClockTime('23:59'), 23 * 60 + 59);
  assert.equal(formatClockMinutes(parseClockTime('7h30min')!), '07:30');
  assert.equal(parseClockTime('7min'), null, 'minutes alone are not a time of day');
  assert.equal(parseClockTime('19h'), 19 * 60);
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
  assert.equal(fromLocalInputValue('2026-02-30T10:00'), null);
  assert.equal(fromLocalInputValue('2026-12-10T24:00'), null);
  assert.equal(fromLocalInputValue('2026-12-10 19:30'), null);
  assert.equal(composeDateTime('2026-12-10', '19:3'), '');
  assert.equal(composeDateTime('2026-12-10', '7:'), '');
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

test('local date-time values become the right instant in any time zone, without the engine parsing the text', () => {
  const run = (zone: string, value: string) =>
    execFileSync(process.execPath, ['--import', 'tsx', '-e', `import('${whenModule}').then(m => process.stdout.write(String(m.fromLocalInputValue(${JSON.stringify(value)}))))`], {
      env: { ...process.env, TZ: zone },
    }).toString();
  assert.equal(run('America/Sao_Paulo', '2026-12-10T20:05'), '2026-12-10T23:05:00.000Z');
  assert.equal(run('Asia/Kolkata', '2026-12-10T20:05'), '2026-12-10T14:35:00.000Z');
  assert.equal(run('America/New_York', '2026-07-01T12:00'), '2026-07-01T16:00:00.000Z');
  assert.equal(run('America/New_York', '2026-12-01T12:00'), '2026-12-01T17:00:00.000Z');
  assert.equal(run('America/New_York', '2026-03-08T02:30'), '2026-03-08T07:30:00.000Z');
});
