import assert from 'node:assert/strict';
import test from 'node:test';
import { nextTabToWarm, slidesBetween, tabOfPath, TAB_HREFS, TAB_ROUTES } from '../../apps/mobile/src/shell/tab-pager';

test('every main tab has its own path and is found again from it', () => {
  for (const tab of TAB_ROUTES) assert.equal(tabOfPath(TAB_HREFS[tab]), tab);
  assert.equal(tabOfPath('/jogos?q=zelda'), 'jogos');
  assert.equal(tabOfPath('/jogos/123'), null);
  assert.equal(tabOfPath('/c/outro'), null);
});

test('the pager slides only between main tabs, never under a page that is closing', () => {
  assert.equal(slidesBetween('/inicio', '/clube'), true);
  assert.equal(slidesBetween('/inicio', '/biblioteca'), true);
  assert.equal(slidesBetween('/jogos/123', '/clube'), false);
  assert.equal(slidesBetween('/clube', '/jogos/123'), false);
});

test('only the tabs next to the one on screen are prepared, right first', () => {
  assert.equal(nextTabToWarm('inicio', new Set(['inicio'])), 'clube');
  assert.equal(nextTabToWarm('inicio', new Set(['inicio', 'clube'])), null);
  assert.equal(nextTabToWarm('clube', new Set(['clube'])), 'jogos');
  assert.equal(nextTabToWarm('clube', new Set(['clube', 'jogos'])), 'inicio');
  assert.equal(nextTabToWarm('biblioteca', new Set(['biblioteca'])), 'jogos');
  assert.equal(nextTabToWarm('jogos', new Set(TAB_ROUTES)), null);
});
