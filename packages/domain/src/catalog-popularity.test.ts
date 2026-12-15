import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POPULARITY_MAX, catalogPopularity, morePopularFirst, popularityOrderSql } from './catalog-popularity';

test('popularity is the Wikidata sitelink count, kept within the index range', () => {
  assert.equal(catalogPopularity({ sitelinks: 13 }), 13);
  assert.equal(catalogPopularity({ sitelinks: 250 }), POPULARITY_MAX);
  assert.equal(catalogPopularity({ sitelinks: -2 }), 0);
  assert.equal(catalogPopularity({ sitelinks: null }), 0);
  assert.equal(catalogPopularity({}), 0);
});

test('more popular games come first, then the curated priority', () => {
  const games = [
    { title: 'curated', popularity: 10, priority: 9000 },
    { title: 'famous', popularity: 66, priority: 0 },
    { title: 'tie', popularity: 10, priority: 9500 },
    { title: 'unknown' },
  ];
  assert.deepEqual(games.sort(morePopularFirst).map(game => game.title), ['famous', 'tie', 'curated', 'unknown']);
  assert.equal(popularityOrderSql('i'), 'i.popularity DESC,i.priority DESC');
});
