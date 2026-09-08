import test from 'node:test';
import assert from 'node:assert/strict';
import { selectImages } from './catalog-media-selection.mjs';
const candidate = url => ({url,role:'unclassified',publication:'needs_rights_review'});
test('Celeste excludes preview duplicates and retains five distinct full scenes',()=>{
  const input = Array.from({length:5},(_,i)=>[
    candidate(`https://www.celestegame.com/images/screenshots/0${i}.png`),
    candidate(`https://www.celestegame.com/images/screenshots/p0${i}.png`),
  ]).flat();
  assert.equal(selectImages(input,'Q28451532').length,5);
});
test('Hades ranks screenshots before site chrome and deduplicates CDN sizes',()=>{
  const result=selectImages([candidate('https://www.supergiantgames.com/icon.png'),candidate('https://images.ctfassets.net/a/hades_09-dec-2019_05.jpg?w=1920'),candidate('https://images.ctfassets.net/a/hades_09-dec-2019_05.jpg?w=300')],'Q59756366');
  assert.equal(result.length,2);
  assert.equal(result[0].role,'screenshot_candidate');
  assert.equal(result[0].publication,'needs_rights_review');
});
test('Unknown filenames remain unclassified and roles never grant publication rights',()=>{
  assert.equal(selectImages([candidate('https://example.com/header.jpg')],'unknown')[0].role,'unclassified');
});
