import assert from 'node:assert/strict';
import test from 'node:test';
import { deckTagLetter, deckTagLine, deckTagRays, deckTagShift, deckTagSkew } from './deck-tag';

const shown = (choice: 'would_play' | 'would_not_play' | 'neutral', letters: number, lean: number) => Array.from({ length: letters }, (_, i) => deckTagLetter(choice, i, letters, lean, false));

test('the letters land one by one from the side the card came from and all sit flat at the voting point', () => {
  assert.deepEqual(shown('would_play', 7, 0.3).map((letter) => letter.alpha), [1, 1, 1, 1, 0, 0, 0]);
  assert.deepEqual(shown('would_not_play', 3, 0.15).map((letter) => letter.alpha), [0, 0, 1]);
  for (const choice of ['would_play', 'would_not_play'] as const) for (const letter of shown(choice, 7, 1)) assert.deepEqual([letter.x, Math.abs(letter.y), letter.scale, letter.alpha], [0, 0, 1, 1]);
});

test('neutral stays calm: no slam, the word only opens from the middle, evenly to both sides', () => {
  const word = shown('neutral', 6, 1);
  assert.ok(word.every((letter) => letter.y === 0 && letter.scale === 1 && letter.alpha === 1));
  assert.ok(Math.abs(word[0].x + word[5].x) < 1e-9 && word[0].x < 0);
  assert.equal(deckTagSkew('neutral'), 0);
  assert.deepEqual(deckTagLine(1, false), { alpha: 1, scale: 1 });
});

test('the word slides against the drag, so it stays on the part of the card still on screen', () => {
  assert.ok(deckTagShift('would_play', 1) < 0 && deckTagShift('would_not_play', 1) > 0);
  assert.equal(deckTagShift('neutral', 1), 0);
});

test('with reduced motion the word only fades', () => {
  assert.deepEqual(deckTagLetter('would_play', 2, 7, 0.4, true), { x: 0, y: 0, scale: 1, alpha: 0.4 });
  assert.equal(deckTagRays(0.4, true).scale, 1);
  assert.deepEqual(deckTagLine(0.4, true), { alpha: 0.4, scale: 1 });
});
