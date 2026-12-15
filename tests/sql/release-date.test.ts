import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { isReleased, isUpcoming, newestReleaseFirst, periodEnd, releaseSql, soonestReleaseFirst, type DatedGame } from '@clube-do-jogo/domain/release-date';
import { connect } from './phase2-helpers';

const db = connect();
before(() => db.connect());
after(() => db.end());

const today = '2026-12-03';
const games: DatedGame[] = ['2025', '2026-12-10', '2027', '2026-12-03', '2027-01-15', '2025-12-31', '2026', '2026-11', '2027-01']
  .map(release_date => ({ release_date, release_year: Number(release_date.slice(0, 4)) }));
games.push({ release_year: 2024 }, { release_year: 2028 }, { release_date: null, release_year: null }, { release_date: null, release_year: null, awaiting_release: true });
const sql = releaseSql('p');

async function ordered(where: string, order: string) {
  const { rows } = await db.query(`SELECT p FROM jsonb_array_elements($1::jsonb) p WHERE ${where} $2::text ORDER BY ${order}`, [
    JSON.stringify(games), periodEnd(today)]);
  return rows.map(row => row.p);
}

test('Postgres splits and orders releases exactly like the domain rule', async () => {
  const plain = JSON.parse(JSON.stringify(games)) as DatedGame[];
  assert.deepEqual(await ordered(`${sql.ends} <=`, `${sql.starts} DESC NULLS LAST`),
    plain.filter(game => isReleased(game, today)).sort(newestReleaseFirst));
  assert.deepEqual(await ordered(`${sql.upcoming} >`, sql.upcoming),
    plain.filter(game => isUpcoming(game, today)).sort(soonestReleaseFirst));
  assert.equal((await ordered(`${sql.upcoming} >`, sql.upcoming)).at(-1).awaiting_release, true, 'announced games with no date come last');
});
