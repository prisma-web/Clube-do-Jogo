import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, addMonths, calendarBounds, calendarWeekdays, calendarWeeks, clampDate, dateShortcuts, formatCalendarMonth, formatPickerDate, fromISODate, weekdayIndex } from './calendar';
import { formatClockMinutes, parseClockTime } from './when';

test('reads only well-formed ISO days', () => {
  assert.equal(fromISODate('2026-02-30')?.getDate(), 2);
  assert.equal(fromISODate('dez 2026'), null);
  assert.equal(fromISODate(null), null);
});

test('moves across month and year ends', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2024-03-31', -1), '2024-02-29');
});

test('weeks start on Monday and always fill six rows', () => {
  assert.equal(weekdayIndex('2026-12-07'), 0);
  assert.equal(weekdayIndex('2026-12-13'), 6);
  const weeks = calendarWeeks('2026-12-10');
  assert.equal(weeks.length, 6);
  assert.deepEqual(weeks[0].slice(0, 2), ['2026-11-30', '2026-12-01']);
  assert.equal(weeks[5][6], '2027-01-10');
  assert.equal(calendarWeekdays()[0].long, 'segunda-feira');
});

test('clamps and bounds by min and max', () => {
  assert.equal(clampDate('2026-12-20', undefined, '2026-12-10'), '2026-12-10');
  assert.equal(clampDate('2026-01-01', '2026-02-01'), '2026-02-01');
  assert.deepEqual(calendarBounds('2026-12-15', '2026-12-01', '2026-12-31'), { canBack: false, canForward: false });
  assert.deepEqual(calendarBounds('2026-11-15', '2026-10-31', '2026-12-31'), { canBack: true, canForward: true });
});

test('shortcuts offer yesterday for past-only pickers and tomorrow for future-only ones', () => {
  assert.deepEqual(dateShortcuts('2026-12-10', undefined, '2026-12-10'), [['Hoje', '2026-12-10'], ['Ontem', '2026-12-09']]);
  assert.deepEqual(dateShortcuts('2026-12-10', '2026-12-10'), [['Hoje', '2026-12-10'], ['Amanhã', '2026-12-11']]);
  assert.deepEqual(dateShortcuts('2026-12-10', '2026-12-11'), [['Amanhã', '2026-12-11']]);
});

test('formats in Portuguese', () => {
  assert.equal(formatCalendarMonth('2026-12-10'), 'Dezembro de 2026');
  assert.equal(formatPickerDate('2026-12-10'), '10 de dez. de 2026');
  assert.equal(formatPickerDate(''), '');
});

test('reads typed clock times like the web time field', () => {
  assert.equal(parseClockTime('19:30'), 19 * 60 + 30);
  assert.equal(parseClockTime(' 9h '), 9 * 60);
  assert.equal(parseClockTime('9h15'), 9 * 60 + 15);
  assert.equal(parseClockTime('1930'), 19 * 60 + 30);
  assert.equal(parseClockTime('930'), 9 * 60 + 30);
  assert.equal(parseClockTime('20.05'), 20 * 60 + 5);
  assert.equal(parseClockTime('24:00'), null);
  assert.equal(parseClockTime('12:60'), null);
  assert.equal(parseClockTime('meio-dia'), null);
  assert.equal(parseClockTime(''), null);
  assert.equal(formatClockMinutes(9 * 60 + 5), '09:05');
  assert.equal(formatClockMinutes(23 * 60 + 59), '23:59');
});
