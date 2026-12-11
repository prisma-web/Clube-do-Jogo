import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogSearchSql } from '../../apps/web/src/lib/catalog-search-sql';

const NORMALIZE = /btrim\(regexp_replace\(translate\(lower\(/g;
const placeholders = (text: string) => [...new Set([...text.matchAll(/\$(\d+)::/g)].map(match => Number(match[1])))].sort((a, b) => a - b);

test('a search normalizes each title once and ranks each row once', () => {
  const { text } = catalogSearchSql('zelda', {});
  assert.equal(text.match(NORMALIZE)?.length, 2, 'one normalization for the title, one for the aliases');
  assert.equal(text.match(/strict_word_similarity\(/g)?.length, 2, 'the rank expression appears a single time');
  assert.match(text, /n AS MATERIALIZED/);
  assert.match(text, /r AS MATERIALIZED/);
  assert.doesNotMatch(text, /e\.game_id=i\.id/, 'external ids are looked up once, not per row');
});

test('every value is bound to a placeholder that the query uses', () => {
  const cases: Array<[string, Parameters<typeof catalogSearchSql>[1]]> = [
    ['', {}], ['zelda', {}], ['!!!', {}], ['', { sort: 'recent' }], ['', { sort: 'anticipated', genre: 'RPG', platform: 'Nintendo Switch', year: 2020 }],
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
