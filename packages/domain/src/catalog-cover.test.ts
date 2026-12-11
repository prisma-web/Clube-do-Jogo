import assert from 'node:assert/strict';
import test from 'node:test';
import { COVER_THUMB_MAX, coverAspect, coverAspectParam, coverFit, coverTier, withCoverAspect } from './catalog-cover';

const R2 = `https://media.example.net/catalog/covers/${'c'.repeat(64)}.webp`;

test('the cover aspect travels in the URL rounded to three decimals', () => {
  assert.equal(coverAspectParam(600, 338), '1.775');
  assert.equal(coverAspectParam(600, 900), '0.667');
  assert.equal(coverAspectParam(600, 300), '2');
  assert.equal(coverAspectParam(0, 300), null);
  assert.equal(coverAspectParam(600, null), null);
  assert.equal(coverAspectParam(6000, 100), null, 'banners beyond 5:1 carry no hint');
});

test('an R2 cover gains the aspect hint once, before any fragment', () => {
  assert.equal(withCoverAspect(R2, '1.775'), `${R2}?ar=1.775`);
  assert.equal(withCoverAspect(`${R2}?v=2`, '1.775'), `${R2}?v=2&ar=1.775`);
  assert.equal(withCoverAspect(`${R2}#top`, '2'), `${R2}?ar=2#top`);
  assert.equal(withCoverAspect(`${R2}?ar=0.667`, '1.775'), `${R2}?ar=0.667`);
  assert.equal(withCoverAspect(R2, null), R2);
});

test('the aspect is read from production and local cover URLs alike', () => {
  assert.equal(coverAspect(`${R2}?ar=1.775`), 1.775);
  assert.equal(coverAspect(`/api/local-catalog/11111111-1111-4111-8111-111111111111/cover?v=3&fit=contain&ar=2`), 2);
  assert.equal(coverAspect(`${R2}?ar=0.667#x`), 0.667);
  assert.equal(coverAspect(R2), null, 'covers stored before the hint stay unknown');
  assert.equal(coverAspect(`${R2}?bar=2`), null);
  assert.equal(coverAspect(`${R2}?ar=0.1`), null);
  assert.equal(coverAspect(`${R2}?ar=abc`), null);
  assert.equal(coverAspect(null), null);
});

test('a cover is contained only when cropping it would lose more than a tenth of its width', () => {
  assert.equal(coverFit(0.667), 'cover', 'a 2:3 box art fills a 3:4 frame');
  assert.equal(coverFit(0.8), 'cover');
  assert.equal(coverFit(0.84), 'contain', 'a near-square box art is shown whole');
  assert.equal(coverFit(1.775), 'contain');
  assert.equal(coverFit(1.775, 16 / 9), 'cover', 'a wide image fills a wide frame');
  assert.equal(coverFit(2.4, 16 / 9), 'contain');
  assert.equal(coverFit(null), null);
  assert.equal(coverFit(0), null);
});

test('small covers draw the bare image; the game page poster is the only hero', () => {
  assert.equal(coverTier(40), 'thumb');
  assert.equal(coverTier(COVER_THUMB_MAX - 1), 'thumb');
  assert.equal(coverTier(COVER_THUMB_MAX), 'card');
  assert.equal(coverTier(0), 'card', 'an unmeasured frame is treated as a card');
  assert.equal(coverTier(undefined), 'card');
  assert.equal(coverTier(104, true), 'hero');
});
