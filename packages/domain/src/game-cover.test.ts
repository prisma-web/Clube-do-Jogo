import assert from 'node:assert/strict';
import test from 'node:test';
import { firstUsableScreenshot, gameCoverUrl, usableImageUrl } from './game-cover';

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
  assert.equal(firstUsableScreenshot(['', '  ', null, '/game-placeholder.svg', ' https://cdn/x.jpg ', 'https://cdn/y.jpg']), 'https://cdn/x.jpg');
  assert.equal(firstUsableScreenshot(['https://site/game-placeholder.svg']), null);
  assert.equal(firstUsableScreenshot([]), null);
  assert.equal(firstUsableScreenshot(null), null);
  assert.equal(usableImageUrl('/game-placeholder.svg'), null);
  assert.equal(usableImageUrl(' https://cdn/c.jpg'), 'https://cdn/c.jpg');
});
