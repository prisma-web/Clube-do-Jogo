import assert from 'node:assert/strict';
import test from 'node:test';
import { DECK_TAG, deckEdgeGlow, deckGlowLeaving, deckGlowSpot, deckTagArt, deckTagFormed, deckTagGlint, deckTagGlyphs, deckTagLit, deckTagPixel, deckTagHalf, deckTagShift } from './deck-tag';
import { voteChoiceLabels } from './labels';
import type { VoteChoice } from './types';

const CHOICES: readonly VoteChoice[] = ['would_play', 'would_not_play', 'neutral'];
const seen = (choice: VoteChoice, lean: number) => deckTagArt(choice).pixels.filter((pixel) => deckTagPixel(pixel, choice, lean, false).shown);

test('every vote word has pixel letters, and the tilde of NÃO sits on its own rows above the A', () => {
  for (const choice of CHOICES) assert.equal(deckTagGlyphs(voteChoiceLabels[choice]).length, voteChoiceLabels[choice].length);
  assert.deepEqual(deckTagGlyphs('Não').map(({ letter, tilde }) => [letter, tilde]), [['N', false], ['A', true], ['O', false]]);
  const no = deckTagArt('would_not_play');
  const tilde = no.pixels.filter((pixel) => pixel.y < 2);
  assert.ok(tilde.length > 0 && tilde.every((pixel) => pixel.x >= 8 && pixel.x < 16));
  assert.ok(no.pixels.every((pixel) => pixel.y < 2 || pixel.y >= 4));
  assert.throws(() => deckTagGlyphs('Zé'), /No pixel glyph/);
});

test('the words fit the card and NÃO never grows past the largest pixel', () => {
  for (const choice of CHOICES) {
    const art = deckTagArt(choice);
    assert.ok(art.columns * art.unit <= DECK_TAG.width + 1e-9);
    assert.ok(art.unit <= DECK_TAG.maxUnit);
  }
  assert.equal(deckTagArt('would_not_play').unit, DECK_TAG.maxUnit);
});

test('the pixels assemble from the side of the drag and the word is whole before the vote point', () => {
  for (const choice of CHOICES) {
    const art = deckTagArt(choice);
    assert.equal(seen(choice, 0).length, 0);
    const half = seen(choice, 0.4);
    assert.ok(half.length > 0 && half.length < art.pixels.length);
    assert.ok(deckTagFormed(art, 0.9) && !deckTagFormed(art, 0.5));
    for (const pixel of art.pixels) assert.deepEqual(deckTagPixel(pixel, choice, 1, false), { shown: true, dx: 0, dy: 0 });
  }
  const lead = (choice: VoteChoice) => {
    const pixels = seen(choice, 0.3);
    return pixels.reduce((sum, pixel) => sum + pixel.x, 0) / pixels.length / deckTagArt(choice).columns;
  };
  assert.ok(lead('would_play') < 0.5 && lead('would_not_play') > 0.5);
  const arriving = deckTagArt('would_play').pixels.map((pixel) => deckTagPixel(pixel, 'would_play', 0.3, false)).filter((pose) => pose.shown && pose.dx > 0);
  assert.ok(arriving.length > 0 && arriving.every((pose) => pose.dy === 0));
  const falling = deckTagArt('neutral').pixels.map((pixel) => deckTagPixel(pixel, 'neutral', 0.3, false)).filter((pose) => pose.shown && pose.dy > 0);
  assert.ok(falling.length > 0 && falling.every((pose) => pose.dx === 0));
});

test('at the vote point the word blinks white once, then a shine crosses it and it settles', () => {
  const art = deckTagArt('would_play');
  assert.ok(art.pixels.every((pixel) => deckTagLit(art, pixel, deckTagGlint(10))));
  const shining = art.pixels.filter((pixel) => deckTagLit(art, pixel, deckTagGlint(DECK_TAG.flashMs + DECK_TAG.shineMs / 2)));
  assert.ok(shining.length > 0 && shining.length < art.pixels.length / 2);
  assert.equal(deckTagGlint(DECK_TAG.flashMs + DECK_TAG.shineMs), null);
  assert.equal(deckTagGlint(-1), null);
  assert.ok(art.pixels.every((pixel) => !deckTagLit(art, pixel, null)));
});

test('with reduced motion the whole word only fades in, without moving', () => {
  const art = deckTagArt('neutral');
  for (const pixel of art.pixels) assert.deepEqual(deckTagPixel(pixel, 'neutral', 0.05, true), { shown: true, dx: 0, dy: 0 });
});

test('the word slides back over the card only as far as it takes to stay on screen, and leaves with the card when it flies', () => {
  const place = { centre: 200, screen: 400, card: 300 };
  const half = 120;
  assert.equal(deckTagShift('would_play', 20, half, place), 0);
  const pushed = deckTagShift('would_play', 100, half, place);
  assert.equal(200 + 100 + pushed + half, 400 - DECK_TAG.margin);
  assert.equal(deckTagShift('would_not_play', -100, half, place), -pushed);
  assert.equal(deckTagShift('would_play', 900, half, place), -300 * DECK_TAG.maxShift);
  assert.equal(deckTagShift('neutral', 0, half, place), 0);
  assert.ok(Math.abs(deckTagHalf(deckTagArt('would_play')) - (deckTagArt('would_play').columns / 2 + 1) * deckTagArt('would_play').unit) < 1e-12);
});

test('the screen edge on the side of the vote glows stronger as the card nears the vote point and fades as it flies away', () => {
  assert.equal(deckEdgeGlow(0), 0);
  assert.ok(deckEdgeGlow(0.3) < deckEdgeGlow(0.9) && deckEdgeGlow(0.99) < deckEdgeGlow(1));
  assert.equal(deckGlowLeaving(90, 0, 400), 1);
  assert.ok(deckGlowLeaving(250, 0, 400) < 1 && deckGlowLeaving(0, 250, 400) < 1);
  assert.equal(deckGlowLeaving(-600, 0, 400), 0);
  assert.equal(deckGlowSpot('would_play', 400, 800).x, 400);
  assert.equal(deckGlowSpot('would_not_play', 400, 800).x, 0);
  assert.deepEqual([deckGlowSpot('neutral', 400, 800).x, deckGlowSpot('neutral', 400, 800).y], [200, 800]);
});
