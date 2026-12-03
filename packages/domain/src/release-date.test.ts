import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isReleased, isUpcoming, newestReleaseFirst, releaseDate, soonestReleaseFirst, type DatedGame } from './release-date';

const release = (date: string, precision = 11, event = 'Lançamento — tipo não informado') => ({ date: `+${date}T00:00:00Z`, precision, event });

test('the release date is the soonest one of the year on record, as precise as the source', () => {
  assert.equal(releaseDate([release('2026-07-23'), release('2026-00-00', 9), release('2026-09-03')], 2026), '2026-07-23');
  assert.equal(releaseDate([release('2026-03-00', 10), release('2026-03-05')], 2026), '2026-03-05');
  assert.equal(releaseDate([release('2026-12-01', 10)], 2026), '2026-12');
  assert.equal(releaseDate([release('2027-01-01', 9)], 2027), '2027');
  assert.equal(releaseDate([release('2025-01-10')], 2026), null);
  assert.equal(releaseDate([release('2025-01-10')], null), null);
});

test('early access never dates a game, and a full release wins over untyped dates', () => {
  const early = release('2026-01-15', 11, 'Acesso antecipado');
  assert.equal(releaseDate([early], 2026), null);
  assert.equal(releaseDate([early, release('2026-02-01'), release('2026-09-09', 11, 'Lançamento completo')], 2026), '2026-09-09');
});

const today = '2026-12-03';
const games: DatedGame[] = [
  { release_date: '2025', release_year: 2025 },
  { release_date: '2026-12-10', release_year: 2026 },
  { release_date: '2027', release_year: 2027 },
  { release_date: '2026-12-03', release_year: 2026 },
  { release_date: '2027-01-15', release_year: 2027 },
  { release_date: '2025-12-31', release_year: 2025 },
  { release_date: '2026', release_year: 2026 },
  { release_date: '2026-11', release_year: 2026 },
  { release_date: '2027-01', release_year: 2027 },
  { release_date: null, release_year: null },
];
const dates = (list: DatedGame[]) => list.map(game => game.release_date);

test('releases run from newest to oldest and stop at today', () => {
  assert.deepEqual(dates(games.filter(game => isReleased(game, today)).sort(newestReleaseFirst)),
    ['2026-12-03', '2026-11', '2025-12-31', '2025']);
});

test('upcoming games run from soonest to farthest, vague dates after the exact ones', () => {
  assert.deepEqual(dates(games.filter(game => isUpcoming(game, today)).sort(soonestReleaseFirst)),
    ['2026-12-10', '2026', '2027-01-15', '2027-01', '2027']);
});

test('a catalog without dates splits by year: this year is out, next year is not', () => {
  assert.ok(isReleased({ release_year: 2026 }, today));
  assert.ok(!isUpcoming({ release_year: 2026 }, today));
  assert.ok(isUpcoming({ release_year: 2027 }, today));
  assert.ok(!isReleased({ release_year: 2027 }, today));
});
