import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareEntries,
  countGames,
  formatAgo,
  groupEntriesByMonth,
  logSetsStatus,
  parseDay,
  shelvesByStatus,
  shiftPlayedDay,
  isFavoriteHidden,
  sortFavorites,
  suggestedLogStatus,
  todayISO,
  upsertEntry,
} from './diary-view';

const log = (id: string, played_on: string, created_at = '2026-11-01T10:00:00Z', status_after: 'playing' | 'finished' | null = null) =>
  ({ id, played_on, created_at, status_after });

test('days are local calendar days and never move past today', () => {
  assert.equal(todayISO(new Date(2026, 10, 5, 23, 59)), '2026-11-05');
  assert.equal(parseDay('2026-11-12').getDate(), 12);
  const now = new Date(2026, 10, 24, 12);
  assert.equal(shiftPlayedDay('2026-11-24', -1, now), '2026-11-23');
  assert.equal(shiftPlayedDay('2026-11-24', 1, now), '2026-11-24');
  assert.equal(shiftPlayedDay('2026-03-01', -1, now), '2026-02-28');
});

test('entries keep diary order and group by month', () => {
  const entries = upsertEntry([log('a', '2026-11-03'), log('b', '2026-10-30')], log('c', '2026-11-03', '2026-11-04T00:00:00Z'));
  assert.deepEqual(entries.map(entry => entry.id), ['c', 'a', 'b']);
  assert.ok(compareEntries(entries[0], entries[1]) < 0);
  const groups = groupEntriesByMonth(entries);
  assert.deepEqual(groups.map(group => [group.key, group.label, group.entries.length]), [
    ['2026-11', 'novembro de 2026', 2],
    ['2026-10', 'outubro de 2026', 1],
  ]);
});

test('a log sets the status unless a later session carries one', () => {
  const older = log('old', '2026-11-01', undefined, 'playing');
  const newer = log('new', '2026-11-05', undefined, 'finished');
  assert.equal(logSetsStatus(older, [newer]), false);
  assert.equal(logSetsStatus(newer, [older]), true);
  assert.equal(logSetsStatus(log('none', '2026-11-06'), []), false);
  assert.equal(suggestedLogStatus(null), 'playing');
  assert.equal(suggestedLogStatus('want'), 'playing');
  assert.equal(suggestedLogStatus('paused'), 'paused');
});

test('shelves, favorites and counts', () => {
  const shelves = shelvesByStatus([{ status: 'want' as const, id: 1 }, { status: 'finished' as const, id: 2 }]);
  assert.equal(shelves.want.length, 1);
  assert.equal(shelves.completed.length, 0);
  const favorites = sortFavorites([
    { id: 'x', position: null, created_at: '2026-01-01' },
    { id: 'y', position: 2, created_at: '2026-01-01' },
    { id: 'z', position: 1, created_at: '2026-01-01', hidden: true },
    { id: 'off', position: null, created_at: '2026-05-01', hidden: true },
    { id: 'new', position: null, created_at: '2026-03-01' },
  ]);
  assert.deepEqual(favorites.map(item => item.id), ['z', 'y', 'new', 'x', 'off'], 'placed, then the newest, then the hidden');
  assert.deepEqual(favorites.filter(isFavoriteHidden).map(item => item.id), ['off'], 'a place on the profile wins over hidden');
  assert.equal(countGames(1), '1 jogo');
  assert.equal(countGames(3), '3 jogos');
});

test('feed times read naturally', () => {
  const now = new Date(2026, 10, 24, 12, 0);
  assert.equal(formatAgo(new Date(2026, 10, 24, 11, 59, 40).toISOString(), now), 'agora');
  assert.equal(formatAgo(new Date(2026, 10, 24, 11, 30).toISOString(), now), 'há 30 min');
  assert.equal(formatAgo(new Date(2026, 10, 24, 8, 0).toISOString(), now), 'há 4 h');
  assert.equal(formatAgo(new Date(2026, 10, 23, 8, 0).toISOString(), now), 'ontem');
  assert.equal(formatAgo(new Date(2026, 10, 20, 8, 0).toISOString(), now), 'há 4 dias');
  assert.equal(formatAgo(new Date(2026, 10, 2, 8, 0).toISOString(), now), '2 de nov.');
});
