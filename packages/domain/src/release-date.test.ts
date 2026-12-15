import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announcementDate, isReleased, isUpcoming, newestReleaseFirst, releaseDate, releaseDates, soonestReleaseFirst, type DatedGame } from './release-date';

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

test('a delay moves the date only when Wikidata deprecates the old one', () => {
  const old = { ...release('2026-05-26'), rank: 'normal' };
  const current = { ...release('2026-11-19'), rank: 'preferred' };
  assert.equal(releaseDate([{ ...old, rank: 'deprecated' }, current], 2026), '2026-11-19');
  assert.equal(releaseDate([{ ...old, rank: 'deprecated' }, { ...current, rank: 'normal' }], 2026), '2026-11-19');
  assert.equal(releaseDate([old, current], 2026), '2026-05-26', 'preferred often marks a region or edition, not the first release');
});

test('an announced game without a date is upcoming and comes after every dated one', () => {
  const waiting: DatedGame = { release_date: null, release_year: null, awaiting_release: true };
  assert.ok(isUpcoming(waiting, today));
  assert.ok(!isReleased(waiting, today));
  assert.ok(!isUpcoming({ release_date: null, release_year: null }, today), 'an undated game with no announcement stays out');
  assert.deepEqual(dates([waiting, ...games].filter(game => isUpcoming(game, today)).sort(soonestReleaseFirst)),
    ['2026-12-10', '2026', '2027-01-15', '2027-01', '2027', null]);
});

test('the announcement date is the earliest best-ranked one, as precise as the source', () => {
  const claim = (date: string, precision = 11, rank = 'normal') => ({ date: `+${date}T00:00:00Z`, precision, rank });
  assert.equal(announcementDate([claim('2025-04-19'), claim('2024-12-12')]), '2024-12-12');
  assert.equal(announcementDate([claim('2025-04-19', 11, 'preferred'), claim('2024-12-12')]), '2025-04-19');
  assert.equal(announcementDate([claim('2024-12-00', 10), claim('2024-12-12', 11, 'deprecated')]), '2024-12');
  assert.equal(announcementDate([]), null);
});

test('every non-deprecated release counts: a preferred rank is not the first release', () => {
  const claim = (date: string, precision = 11, rank = 'normal') => ({ date: `+${date}T00:00:00Z`, precision, rank, event: null });
  const releases = [claim('1999-06-19'), claim('2000-11-14', 11, 'preferred'), claim('1998-01-01', 11, 'deprecated')];
  assert.deepEqual(releaseDates(releases).dates, ['1999-06-19', '2000-11-14']);
  assert.equal(releaseDate(releases, 1999), '1999-06-19');
  assert.equal(releaseDate([claim('2025-05-02'), claim('2027-02-01', 11, 'preferred')], 2025), '2025-05-02');
});
