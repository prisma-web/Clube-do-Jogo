import assert from 'node:assert/strict';
import test from 'node:test';
import { HOME_SECTION_MINIMUM, trendingFromCatalog, withoutThinSections, type ExploreHome } from './explore';
import type { Game } from './types';

const game = (id: string): Game => ({ id, title: id, duration_hours: 1, average_rating: 80, image_url: '/a.webp', description: '', release_year: 2020 });
const games = (count: number) => Array.from({ length: count }, (_, n) => game(`g${n}`));

const home = (count: number): ExploreHome => ({
  posts: [],
  recent: games(count),
  upcoming: games(HOME_SECTION_MINIMUM.upcoming),
  trending: trendingFromCatalog(games(count)),
  reviews: [],
  lists: [],
  people: [],
});

test('a section with too little to show comes empty, a full one comes whole', () => {
  const thin = withoutThinSections(home(HOME_SECTION_MINIMUM.recent - 1));
  assert.deepEqual([thin.recent, thin.trending], [[], []]);
  assert.equal(thin.upcoming.length, HOME_SECTION_MINIMUM.upcoming);
  const full = home(HOME_SECTION_MINIMUM.recent);
  assert.deepEqual(withoutThinSections(full), full);
});

test('catalog popularity becomes a trend without a people count', () => {
  assert.deepEqual(trendingFromCatalog([game('hades')]), [{ game: { id: 'hades', title: 'hades', image_url: '/a.webp', release_year: 2020 }, people: null }]);
});
