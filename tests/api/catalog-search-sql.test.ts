import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogSearchSql } from '../../apps/web/src/lib/catalog-search-sql';

const NORMALIZE = /btrim\(regexp_replace\(translate\(lower\(/g;
const placeholders = (text: string) => [...new Set([...text.matchAll(/\$(\d+)::/g)].map(match => Number(match[1])))].sort((a, b) => a - b);

test('a search ranks each row once', () => {
  const { text } = catalogSearchSql('zelda', {});
  assert.equal(text.match(/strict_word_similarity\(/g)?.length, 2, 'the rank expression appears a single time');
  assert.match(text, /n AS MATERIALIZED/);
  assert.match(text, /r AS MATERIALIZED/);
  assert.doesNotMatch(text, /e\.game_id=i\.id/, 'external ids are looked up once, not per row');
});

test('every value is bound to a placeholder that the query uses', () => {
  const cases: Array<[string, Parameters<typeof catalogSearchSql>[1]]> = [
    ['', {}], ['zelda', {}], ['!!!', {}], ['', { sort: 'recent' }], ['', { sort: 'anticipated', genre: 'RPG', platform: 'Nintendo Switch', year: 2020 }], ['', { sort: 'announced' }], ['', { sort: 'announced', announcedWithinDays: 90 }], ['metro', { sort: 'anticipated' }],
    ['hades', { sort: 'rated', limit: 10, offset: 5 }], ['wikidata:Q59756366', {}],
  ];
  for (const [query, options] of cases) {
    const { text, values } = catalogSearchSql(query, options);
    assert.deepEqual(placeholders(text), values.map((_, index) => index + 1), `${query} ${JSON.stringify(options)}`);
  }
});

test('browsing without a query skips ranking and external ids', () => {
  const { text } = catalogSearchSql('', { sort: 'recent' });
  assert.doesNotMatch(text, NORMALIZE);
  assert.doesNotMatch(text, /external_game_ids/);
  assert.match(text, /ORDER BY COALESCE/);
});

test('page size and offset stay within bounds', () => {
  assert.deepEqual(catalogSearchSql('', { limit: 500, offset: -3 }).values, [40, 0]);
  assert.deepEqual(catalogSearchSql('', {}).values, [24, 0]);
});

test('announcements run newest first inside a window that ends today', () => {
  const { text, values } = catalogSearchSql('', { sort: 'announced', announcedWithinDays: 90 }, new Date('2026-12-15T12:00:00Z'));
  assert.deepEqual(values.slice(0, 2), ['2026-12-15', '2026-09-16']);
  assert.match(text, /ORDER BY \(p\.payload->>'announced_at'\) COLLATE "C" DESC,i\.popularity DESC,i\.priority DESC,p\.id/);
  assert.equal(catalogSearchSql('', { sort: 'announced' }, new Date('2026-12-15T12:00:00Z')).values[1], '2025-12-15', 'the full list covers a year');
});

test('upcoming games include announced games with no date, ordered by date and then popularity', () => {
  const { text } = catalogSearchSql('', { sort: 'anticipated' });
  assert.match(text, /CASE WHEN \(p\.payload->>'awaiting_release'\)='true' THEN '~' END\) COLLATE "C">\$1::text/);
  assert.match(text, /i\.popularity DESC,i\.priority DESC,p\.id LIMIT/);
  assert.doesNotMatch(catalogSearchSql('metro', { sort: 'anticipated' }).text, /i\.popularity/, 'a typed search keeps its own ranking');
});
