import assert from 'node:assert/strict';
import test from 'node:test';
import { FAVORITE_GENRES_MAX, PROFILE_GENRES, favoriteGenres, profileGenreLabel, toggleGenre } from './profile-genres';

test('stored genres keep their order and drop what the list does not know', () => {
  assert.deepEqual(favoriteGenres(['horror', 'removed-genre', 'rpg', 'horror', 3]), ['horror', 'rpg']);
  assert.deepEqual(favoriteGenres(null), []);
});

test('a person picks up to the limit and unpicks what is there', () => {
  const full = PROFILE_GENRES.slice(0, FAVORITE_GENRES_MAX).map(genre => genre.key);
  assert.deepEqual(toggleGenre(full, 'online'), full);
  assert.deepEqual(toggleGenre(full, full[0]), full.slice(1));
  assert.deepEqual(toggleGenre(['rpg'], 'horror'), ['rpg', 'horror']);
  assert.equal(profileGenreLabel('horror'), 'Terror');
});
