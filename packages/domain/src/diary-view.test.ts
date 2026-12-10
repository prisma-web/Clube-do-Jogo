import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameLog } from './diary';
import {
  arrangeFavoriteEntries,
  favoriteChanges,
  audienceCode,
  compareEntries,
  dayParts,
  formatRegistroDay,
  formatShortDay,
  listPath,
  formatAgo,
  groupEntriesByMonth,
  logSetsStatus,
  parseDay,
  shelvesByStatus,
  isFavoriteHidden,
  sortFavorites,
  todayISO,
  upsertEntry,
} from './diary-view';
import { countGames } from './labels';

const log = (id: string, played_on: string, created_at = '2026-11-01T10:00:00Z', status_after: 'playing' | 'finished' | null = null) =>
  ({ id, played_on, created_at, status_after });

test('days are local calendar days', () => {
  assert.equal(todayISO(new Date(2026, 10, 5, 23, 59)), '2026-11-05');
  assert.equal(parseDay('2026-11-12').getDate(), 12);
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

const registro = (fields: Partial<GameLog>): GameLog => ({
  id: 'r', user_id: 'u', game_id: 'g', played_on: '2026-12-05', status_after: 'finished', rating: null, liked: false,
  review: null, spoiler: false, platform: null, replay: false, visibility: 'public', created_at: '', updated_at: '', ...fields,
});

test('short days are written in Portuguese', () => {
  assert.equal(formatShortDay('2026-03-05'), '5 de mar.');
});

test('a registro day follows the precision and year of its date', () => {
  const thisYear = String(new Date().getFullYear());
  assert.equal(formatRegistroDay(registro({ played_on: '2019-07-04', ended_precision: 'year' })), '2019');
  assert.equal(formatRegistroDay(registro({ played_on: `${thisYear}-03-15`, ended_precision: 'month' })), `mar. ${thisYear}`);
  assert.equal(formatRegistroDay(registro({ played_on: `${thisYear}-03-15`, ended_precision: 'day' })), '15 de mar.');
  assert.equal(formatRegistroDay(registro({ played_on: '2019-07-04', ended_precision: 'day' })), 'jul. 2019');
  assert.equal(formatRegistroDay(registro({ played_on: '1900-01-01' })), 'Sem data');
});

test('the day column shows number and weekday only for exact days', () => {
  assert.deepEqual(dayParts(registro({ played_on: '2026-12-05', ended_precision: 'day' })), { day: '5', weekday: 'sáb' });
  assert.deepEqual(dayParts(registro({ played_on: '2026-12-05', ended_precision: 'month' })), { day: '–', weekday: '' });
  assert.deepEqual(dayParts(registro({ played_on: '1900-01-01' })), { day: '–', weekday: '' });
});

test('counting, list paths and audience codes', () => {
  assert.equal(countGames(0), '0 jogos');
  assert.equal(countGames(2), '2 jogos');
  assert.equal(listPath('abc'), '/listas/abc');
  assert.equal(audienceCode({ follower: true }), 'seguidor');
  assert.equal(audienceCode({ follower: false }), 'publico');
});

test('feed times cross the hour and day boundaries', () => {
  const now = new Date(2026, 10, 24, 12, 0);
  assert.equal(formatAgo(new Date(2026, 10, 24, 11, 0).toISOString(), now), 'há 1 h');
  assert.equal(formatAgo(new Date(2026, 10, 24, 11, 1).toISOString(), now), 'há 59 min');
  assert.equal(formatAgo(new Date(2026, 10, 17, 12, 0).toISOString(), now), '17 de nov.');
});

test('arrangeFavoriteEntries numbers shown favorites in order and clears hidden ones', () => {
  const entries = [
    { id: 'a', position: 4, hidden: false },
    { id: 'b', position: 1, hidden: true },
    { id: 'c', position: null, hidden: false },
  ];
  assert.deepEqual(
    arrangeFavoriteEntries(entries).map(({ id, position }) => [id, position]),
    [
      ['a', 1],
      ['b', null],
      ['c', 2],
    ],
  );
});

test('favoriteChanges names what the organiser added, took out, shows and hides', () => {
  const entry = (id: string, hidden = false) => ({ game: { id, title: id }, position: null, hidden, created_at: '2026-12-01T00:00:00Z' });
  const previous = [entry('hades'), entry('celeste'), entry('outer-wilds', true)];
  const next = [entry('celeste'), entry('tunic'), entry('outer-wilds')];
  assert.deepEqual(favoriteChanges(previous, next), {
    added: ['tunic'],
    removed: ['hades'],
    shown: ['celeste', 'tunic', 'outer-wilds'],
    hidden: [],
  });
  assert.deepEqual(favoriteChanges(next, previous), { added: ['hades'], removed: ['tunic'], shown: ['hades', 'celeste'], hidden: ['outer-wilds'] }, 'undo is the same diff reversed');
});
