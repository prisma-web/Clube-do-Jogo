import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { automaticClubArt, CLUB_ART_COUNT, CLUB_ARTS, clubArt, clubArtMarkup, clubArtSvg, hasClubPicture, isClubArt } from './club-art';

test('every club gets the same automatic art on every platform', () => {
  assert.equal(automaticClubArt('00000000-0000-4000-8000-000000000001'), 2);
  assert.equal(automaticClubArt('a'), 0);
  assert.equal(automaticClubArt('club-x'), 8);
});

test('a chosen art wins over the automatic one, and only valid indexes count', () => {
  assert.equal(clubArt({ id: 'club-x', art: 3 }), 3);
  assert.equal(clubArt({ id: 'club-x', art: null }), 8);
  assert.equal(clubArt({ id: 'club-x', art: CLUB_ART_COUNT }), 8);
  assert.equal(isClubArt(1.5), false);
  assert.equal(isClubArt(-1), false);
  assert.equal(isClubArt(CLUB_ART_COUNT - 1), true);
  assert.equal(hasClubPicture({ id: 'club-x', pictureVersion: '2026-12-01T00:00:00Z' }), true);
  assert.equal(hasClubPicture({ id: 'club-x', pictureVersion: null }), false);
});

test('the drawings stay the ones the web shipped', () => {
  assert.equal(CLUB_ARTS.length, CLUB_ART_COUNT);
  assert.deepEqual(CLUB_ARTS.map(entry => entry.name), ['Fliperama', 'Controle', 'Dados', 'Pixels', 'Cartuchos', 'Constelação', 'Tabuleiro', 'Arcade', 'Memphis', 'Fichas']);
  const digests = CLUB_ARTS.map(entry => createHash('sha256').update(entry.draw(name => `p-${name}`)).digest('hex').slice(0, 16));
  assert.deepEqual(digests, ['ca6af1ad6e1dbce5', 'ac3a04bafa98d589', '3d85fc053edb4f55', 'cf58241c12f91cc6', 'a372dc2dc3f01735', '5902f16d16d413ed', 'baf59308d80cc3d4', 'd08fab854d99657d', '1b294799ffff4759', '36974fb689c70abf']);
});

test('pattern ids carry the prefix so two artworks on one page never clash', () => {
  const markup = clubArtMarkup(7, 'first');
  assert.match(markup, /<pattern id="first-dots"/);
  assert.match(markup, /fill="url\(#first-dots\)"/);
  assert.doesNotMatch(clubArtMarkup(7, 'second'), /first-dots/);
});

test('an unknown art falls back to the first drawing inside a sliced 320 by 180 svg', () => {
  assert.equal(clubArtMarkup(99, 'x'), clubArtMarkup(0, 'x'));
  const svg = clubArtSvg(4);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice">/);
  assert.match(svg, /<\/svg>$/);
});
