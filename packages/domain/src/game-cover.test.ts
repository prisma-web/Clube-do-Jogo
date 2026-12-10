import assert from 'node:assert/strict';
import test from 'node:test';
import { absoluteImageUrl, gameCoverUrl, usableImageUrl } from './game-cover';

test('a stored cover is displayed exactly as stored', () => {
  assert.equal(
    gameCoverUrl('https://images.igdb.com/igdb/image/upload/t_cover_big/co65ac.jpg'),
    'https://images.igdb.com/igdb/image/upload/t_cover_big/co65ac.jpg',
  );
});

test('a game without art falls back to the placeholder cover', () => {
  assert.equal(gameCoverUrl(null), 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=400&q=80');
  assert.equal(gameCoverUrl(undefined), 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=400&q=80');
  assert.equal(gameCoverUrl(''), 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=400&q=80');
  assert.equal(gameCoverUrl('   '), 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=400&q=80');
});

test('the first usable screenshot skips blanks and the placeholder image', () => {
  assert.equal(usableImageUrl('/game-placeholder.svg'), null);
  assert.equal(usableImageUrl(' https://cdn/c.jpg'), 'https://cdn/c.jpg');
});

test('an app resolves a cover stored as a site path against the site address', () => {
  assert.equal(absoluteImageUrl('/api/local-catalog/7/cover?v=2', 'https://clube.example/'), 'https://clube.example/api/local-catalog/7/cover?v=2');
  assert.equal(absoluteImageUrl('/api/local-catalog/7/cover', null), null);
  assert.equal(absoluteImageUrl('//cdn.example/c.jpg', null), 'https://cdn.example/c.jpg');
  assert.equal(absoluteImageUrl('https://cdn.example/c.jpg', null), 'https://cdn.example/c.jpg');
  assert.equal(absoluteImageUrl('/game-placeholder.svg', 'https://clube.example'), null);
  assert.equal(absoluteImageUrl('  ', 'https://clube.example'), null);
});
