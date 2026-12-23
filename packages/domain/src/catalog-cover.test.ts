import assert from 'node:assert/strict';
import test from 'node:test';
import { avatarImageWidth } from './avatar';
import { COVER_THUMB_MAX, catalogVariantUrl, coverAspect, coverAspectParam, coverFit, coverTier, coverVariantWidth, catalogImageFor, catalogImageSet, catalogPhoneSrcSet, isCatalogOriginal, smallestCatalogImage, withCoverAspect } from './catalog-cover';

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

const HASH = 'ab'.repeat(32);
const SHOT = `https://media.example.net/catalog/screenshots/${HASH}.webp`;
const AVATAR_BASE = `https://media.example.net/avatars/0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11/${HASH}`;
const AVATAR = `${AVATAR_BASE}.webp`;
const COVER = `https://media.example.net/catalog/covers/${HASH}.webp`;

test('catalog originals map to the width variant on any origin', () => {
  assert.equal(catalogVariantUrl(COVER, 200), `https://media.example.net/catalog/covers/${HASH}.w200.webp`);
  assert.equal(catalogVariantUrl(COVER, 400), `https://media.example.net/catalog/covers/${HASH}.w400.webp`);
  assert.equal(catalogVariantUrl(SHOT, 640), `https://media.example.net/catalog/screenshots/${HASH}.w640.webp`);
  assert.equal(
    catalogVariantUrl(`https://other.example.org/prefix/catalog/covers/${HASH}.webp`, 200),
    `https://other.example.org/prefix/catalog/covers/${HASH}.w200.webp`,
  );
  assert.equal(catalogVariantUrl(`catalog/covers/${HASH}.webp`, 200), `catalog/covers/${HASH}.w200.webp`);
});

test('the aspect hint, other query and the fragment survive the rewrite', () => {
  assert.equal(catalogVariantUrl(`${COVER}?ar=1.775`, 400), `https://media.example.net/catalog/covers/${HASH}.w400.webp?ar=1.775`);
  assert.equal(catalogVariantUrl(`${COVER}?v=2&ar=0.667#top`, 200), `https://media.example.net/catalog/covers/${HASH}.w200.webp?v=2&ar=0.667#top`);
  assert.equal(catalogVariantUrl(`${COVER}#x`, 200), `https://media.example.net/catalog/covers/${HASH}.w200.webp#x`);
  assert.equal(coverAspect(catalogVariantUrl(`${COVER}?ar=1.5`, 200)), 1.5);
});

test('the rewrite is idempotent', () => {
  const once = catalogVariantUrl(COVER, 200);
  assert.equal(catalogVariantUrl(once, 200), once);
  assert.equal(catalogVariantUrl(once, 400), once);
  assert.ok(!catalogVariantUrl(once, 200).includes('.w200.w200'));
});

test('everything that is not a lowercase 64-hex catalog original is untouched', () => {
  const others = [
    '/api/local-catalog/0b1b3a0e-1111-4222-8333-444455556666/cover?v=1&editions=3',
    'https://images.igdb.com/igdb/image/upload/t_cover_big/co1abc.jpg',
    'https://media.example.net/avatars/user/' + HASH + '.webp',
    'data:image/webp;base64,AAAA',
    'blob:https://clube.example/1234',
    '/game-placeholder.svg',
    '',
    `https://media.example.net/catalog/covers/${HASH.toUpperCase()}.webp`,
    `https://media.example.net/catalog/covers/${'a'.repeat(63)}.webp`,
    `https://media.example.net/catalog/covers/${'a'.repeat(65)}.webp`,
    `https://media.example.net/catalog/covers/${HASH}.jpg`,
    `https://media.example.net/catalog/other/${HASH}.webp`,
    `https://media.example.net/catalog/covers/${HASH}.webp.bak`,
    `https://media.example.net/xcatalog/covers/${HASH}.webp`,
  ];
  for (const url of others) assert.equal(catalogVariantUrl(url, 200), url, url);
  assert.equal(isCatalogOriginal(COVER), true);
  assert.equal(isCatalogOriginal(catalogVariantUrl(COVER, 200)), false);
  assert.equal(isCatalogOriginal(null), false);
});

test('the variant width is the smallest that covers the rendered pixels', () => {
  assert.equal(coverVariantWidth(100, 2), 200);
  assert.equal(coverVariantWidth(100, 3), 400);
  assert.equal(coverVariantWidth(200, 1), 200);
  assert.equal(coverVariantWidth(201, 1), 400);
  assert.equal(coverVariantWidth(200, 2), 400);
  assert.equal(coverVariantWidth(201, 2), null);
  assert.equal(coverVariantWidth(300, 3), null);
  assert.equal(coverVariantWidth(120, 0), 200);
  assert.equal(coverVariantWidth(0, 2), null);
  assert.equal(coverVariantWidth(undefined, 2), null);
});

test('a dense phone screen shows a grid cover at twice its size, not at every pixel', () => {
  assert.equal(coverVariantWidth(173, 2.75), 400);
  assert.equal(coverVariantWidth(200, 3), 400);
  assert.equal(coverVariantWidth(201, 3), null);
  assert.equal(coverVariantWidth(66, 3), 200);
  assert.equal(coverVariantWidth(72, 3), 200);
  assert.equal(coverVariantWidth(74, 3), 400);
});

test('the browser can choose between every width of a catalog image', () => {
  assert.deepEqual(catalogImageSet(`${COVER}?ar=0.667`), {
    src: `https://media.example.net/catalog/covers/${HASH}.w400.webp?ar=0.667`,
    srcSet: [
      `https://media.example.net/catalog/covers/${HASH}.w200.webp?ar=0.667 200w`,
      `https://media.example.net/catalog/covers/${HASH}.w400.webp?ar=0.667 400w`,
      `${COVER}?ar=0.667 600w`,
    ].join(', '),
  });
  assert.deepEqual(catalogImageSet(SHOT), {
    src: `https://media.example.net/catalog/screenshots/${HASH}.w960.webp`,
    srcSet: `https://media.example.net/catalog/screenshots/${HASH}.w640.webp 640w, https://media.example.net/catalog/screenshots/${HASH}.w960.webp 960w, ${SHOT} 1280w`,
  });
  assert.equal(catalogImageSet(AVATAR)?.srcSet, `${AVATAR_BASE}.w160.webp 160w, ${AVATAR_BASE}.w320.webp 320w, ${AVATAR} 512w`);
  for (const url of [null, undefined, '', '/game-placeholder.svg', 'https://images.igdb.com/igdb/image/upload/t_cover_big/co1abc.jpg', catalogVariantUrl(COVER, 200)])
    assert.equal(catalogImageSet(url), null, String(url));
});

test('a fixed width downloads the smallest file that covers the screen pixels, and the original beyond the largest', () => {
  assert.equal(catalogImageFor(COVER, 40, 3), catalogVariantUrl(COVER, 200));
  assert.equal(catalogImageFor(COVER, 113, 2.75), catalogVariantUrl(COVER, 400));
  assert.equal(catalogImageFor(COVER, 180, 3), catalogVariantUrl(COVER, 400));
  assert.equal(catalogImageFor(COVER, 240, 3), COVER);
  assert.equal(catalogImageFor(SHOT, 40, 3), catalogVariantUrl(SHOT, 640));
  assert.equal(catalogImageFor(COVER, 0, 3), COVER);
  assert.equal(smallestCatalogImage(COVER), catalogVariantUrl(COVER, 200));
  assert.equal(smallestCatalogImage(SHOT), catalogVariantUrl(SHOT, 640));
  assert.equal(catalogImageFor('https://media.example.net/avatars/a.webp', 40, 3), 'https://media.example.net/avatars/a.webp');
});

test('a screenshot stops at 960 px on a dense phone and keeps every pixel elsewhere', () => {
  assert.equal(catalogImageFor(SHOT, 320, 2), catalogVariantUrl(SHOT, 640));
  assert.equal(catalogImageFor(SHOT, 480, 2), catalogVariantUrl(SHOT, 960));
  assert.equal(catalogImageFor(SHOT, 481, 2), SHOT);
  assert.equal(catalogImageFor(SHOT, 440, 3), catalogVariantUrl(SHOT, 960));
  assert.equal(catalogImageFor(SHOT, 441, 3), SHOT);
  assert.equal(catalogPhoneSrcSet(SHOT), `${catalogVariantUrl(SHOT, 640)} 640w, ${catalogVariantUrl(SHOT, 960)} 960w`);
  for (const url of [COVER, AVATAR, null, undefined, '/x.png']) assert.equal(catalogPhoneSrcSet(url), null, String(url));
});

test('an uploaded avatar has WebP variants whatever the format of the original', () => {
  for (const type of ['webp', 'jpg', 'png']) assert.equal(catalogImageFor(`${AVATAR_BASE}.${type}`, 40, 3), `${AVATAR_BASE}.w160.webp`, type);
  assert.equal(catalogImageFor(AVATAR, 88, 3), `${AVATAR_BASE}.w320.webp`);
  assert.equal(catalogImageFor(AVATAR, 176, 2), AVATAR);
  assert.equal(catalogImageFor(`${AVATAR_BASE}.w160.webp`, 40, 3), `${AVATAR_BASE}.w160.webp`);
  assert.equal(catalogImageFor(`https://media.example.net/clubs/0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11/${HASH}.webp`, 40, 3), `https://media.example.net/clubs/0b6f2f6e-3f1c-4c1e-9a43-5d2b8e0b7c11/${HASH}.webp`);
  assert.equal(isCatalogOriginal(AVATAR), false);
});

test('an avatar asks for the pixels its zoom and square crop really show', () => {
  assert.equal(avatarImageWidth(COVER, 40, null), 40);
  assert.equal(avatarImageWidth(COVER, 40, { x: 50, y: 50, zoom: 2.5 }), 100);
  assert.equal(avatarImageWidth(SHOT, 90, null), 160);
  assert.equal(avatarImageWidth(SHOT, 90, { x: 50, y: 50, zoom: 2 }), 320);
  assert.equal(avatarImageWidth(null, 40, null), 40);
});
