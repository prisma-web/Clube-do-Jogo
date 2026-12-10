import assert from 'node:assert/strict';
import test from 'node:test';
import { QUICK_CARD_BACK_DOTS, quickCardBackArtSvg, quickCardBackMarkSvg } from './quick-card-back';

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
