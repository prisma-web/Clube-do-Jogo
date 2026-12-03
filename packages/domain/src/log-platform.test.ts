import assert from 'node:assert/strict';
import test from 'node:test';
import { logPlatformChoices } from './log-platform';

test('offers only the platforms the game exists on, deduplicated', () => {
  const { options, custom } = logPlatformChoices({ gamePlatforms: ['PC', ' PS5 ', 'pc', '', null] });
  assert.deepEqual(options, ['PC', 'PS5']);
  assert.equal(custom, null);
});

test('platforms the person owns come first and never add consoles the game lacks', () => {
  const { options } = logPlatformChoices({ gamePlatforms: ['PC', 'PS5', 'Switch'], owned: ['switch', 'Xbox Series X'] });
  assert.deepEqual(options, ['Switch', 'PC', 'PS5']);
});

test('a game without platforms has no options', () => {
  assert.deepEqual(logPlatformChoices({ gamePlatforms: null }), { options: [], custom: null });
  assert.deepEqual(logPlatformChoices({ gamePlatforms: [], owned: ['PC'] }), { options: [], custom: null });
});

test('a saved platform outside the list is kept as the custom value', () => {
  assert.deepEqual(logPlatformChoices({ gamePlatforms: ['PC'], current: ' Steam Deck ' }), { options: ['PC'], custom: 'Steam Deck' });
  assert.equal(logPlatformChoices({ gamePlatforms: ['PC'], current: 'pc' }).custom, null);
  assert.equal(logPlatformChoices({ gamePlatforms: ['PC'], current: '  ' }).custom, null);
});
