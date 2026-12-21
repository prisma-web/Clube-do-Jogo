import assert from 'node:assert/strict';
import test from 'node:test';
import { QUICK_CARD_BACK_DOTS, quickCardBackArtSvg, quickCardBackMarkSvg, quickCardBubbleSvg, quickCardButtonSvg } from './quick-card-back';

test('the card back art is one deterministic SVG sized like the card, with the four console colours', () => {
  const art = quickCardBackArtSvg();
  assert.equal(art, quickCardBackArtSvg());
  assert.match(art, /^<svg [^>]*viewBox="0 0 630 880"/);
  assert.equal(art.match(/<ellipse /g)?.length, 96);
  for (const color of QUICK_CARD_BACK_DOTS) assert.ok(art.includes(`stroke="${color}"`));
});

test('the card back mark is the logo bubble with one dome per console colour', () => {
  const mark = quickCardBackMarkSvg();
  assert.match(mark, /^<svg [^>]*viewBox="-250 -250 500 500"/);
  assert.equal(mark.match(/<radialGradient /g)?.length, QUICK_CARD_BACK_DOTS.length);
  assert.ok(mark.trim().endsWith('</svg>'));
});

test('the opening draws the same mark in parts: the bubble without domes and one dome per button', () => {
  const mark = quickCardBackMarkSvg();
  const bubble = quickCardBubbleSvg();
  assert.match(bubble, /viewBox="-250 -250 500 500"/);
  assert.equal(bubble.match(/<radialGradient /g), null);
  QUICK_CARD_BACK_DOTS.forEach((_, slot) => {
    const button = quickCardButtonSvg(slot);
    assert.match(button, /viewBox="-50 -50 100 100"/);
    const gradient = /<radialGradient [\s\S]*?<\/radialGradient>/.exec(button)![0];
    assert.ok(mark.includes(gradient));
  });
});
