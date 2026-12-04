import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameLog } from '@clube-do-jogo/domain';
import { pickerPage, turnPage } from '../../apps/mobile/src/features/diary/date-picker-core';
import { dateText, entryDay, registroDetail, withoutRegistro } from '../../apps/mobile/src/features/diary/registro-core';

const today = '2026-12-04';
const registro = (id: string, changes: Partial<GameLog> = {}): GameLog => ({
  id, user_id: 'u', game_id: 'g', played_on: '2026-11-20', status_after: 'finished', rating: null, liked: false, review: null, spoiler: false,
  platform: null, replay: false, visibility: 'public', started_on: null, started_precision: null, ended_precision: 'day',
  created_at: '2026-11-20T12:00:00Z', updated_at: '2026-11-20T12:00:00Z', ...changes,
});

test('diary rows show only the part of the date the person remembers', () => {
  assert.deepEqual(entryDay(registro('day'), 'month'), { number: '20', caption: 'nov' });
  assert.deepEqual(entryDay(registro('day'), 'weekday'), { number: '20', caption: 'sex' });
  assert.deepEqual(entryDay(registro('month', { played_on: '2026-11-01', ended_precision: 'month' }), 'weekday'), { number: '–', caption: 'nov' });
  assert.deepEqual(entryDay(registro('year', { played_on: '2014-01-01', ended_precision: 'year' }), 'weekday'), { number: '–', caption: '2014' });
  assert.deepEqual(entryDay(registro('undated', { played_on: '1970-01-01', ended_precision: null }), 'weekday'), { number: '–', caption: '' });
  const open = registro('open', { status_after: 'playing', played_on: '2026-12-01', started_on: '2026-12-01', started_precision: 'day', ended_precision: null });
  assert.equal(entryDay(open, 'month').number, '1');
});

test('removing the latest registro returns to the status of the previous one', () => {
  const older = registro('older');
  const replaying = registro('newer', { status_after: 'playing', played_on: '2026-12-01', started_on: '2026-12-01', started_precision: 'day', ended_precision: null });
  assert.deepEqual(withoutRegistro([replaying, older], 'newer'), { status: 'finished', registros: [older] });
  assert.deepEqual(withoutRegistro([older], 'older'), { status: null, registros: [] });
});

test('the form names the chosen date and the row describes the registro', () => {
  assert.equal(dateText({ date: today, precision: 'day' }, today), 'Hoje');
  assert.equal(dateText(null, today), 'Não lembro');
  assert.equal(dateText({ date: '2026-03-01', precision: 'month' }, today), 'Março de 2026');
  assert.equal(registroDetail(registro('a', { platform: 'PC' })), 'Finalizado · PC');
  assert.equal(registroDetail(registro('a', { platform: 'PC', review: 'Lindo.' })), '“Lindo.”');
});

test('the day page aligns the month with the week and stops at today', () => {
  const page = pickerPage('day', today, { date: '2026-12-02', precision: 'day' }, today);
  assert.equal(page.title, 'Dezembro de 2026');
  assert.equal(page.cells.length, 42);
  assert.equal(page.cells.findIndex(cell => cell?.label === '1'), 2);
  assert.deepEqual(page.cells.filter(cell => cell?.selected).map(cell => cell?.date), ['2026-12-02']);
  assert.equal(page.cells.find(cell => cell?.label === '5')?.disabled, true);
  assert.equal(page.cells.find(cell => cell?.label === '4')?.disabled, false);
  assert.deepEqual([page.hasPrevious, page.hasNext], [true, false]);
});

test('month and year pages', () => {
  const months = pickerPage('month', '2025-06-10', { date: '2025-06-10', precision: 'month' }, today);
  assert.deepEqual([months.title, months.cells.length, months.hasNext], ['2025', 12, true]);
  assert.deepEqual(months.cells.filter(cell => cell?.selected).map(cell => cell?.date), ['2025-06-01']);
  const years = pickerPage('year', today, null, today);
  assert.equal(years.cells.find(cell => cell?.label === '2027')?.disabled, true);
  assert.equal(years.cells.some(cell => cell?.selected), false);
  assert.equal(turnPage('day', '2026-01-15', -1), '2025-12-01');
  assert.equal(turnPage('month', '2026-01-15', 1), '2027-01-01');
  assert.equal(turnPage('year', '2026-01-15', -1), '2014-01-01');
});

test('the first pages cannot go before 1971', () => {
  assert.equal(pickerPage('day', '1971-01-01', null, today).hasPrevious, false);
  assert.equal(pickerPage('day', '1971-02-01', null, today).hasPrevious, true);
  assert.equal(pickerPage('month', '1971-01-01', null, today).hasPrevious, false);
  const years = pickerPage('year', '1971-01-01', null, today);
  assert.equal(years.hasPrevious, false);
  assert.deepEqual(years.cells.filter(cell => cell?.disabled).map(cell => cell?.label), ['1968', '1969', '1970']);
});
