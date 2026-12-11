import assert from 'node:assert/strict';
import test from 'node:test';
import { sectionOfPath, sectionOfRoute } from '../../apps/mobile/src/shell/sections';
import { TAB_HREFS, TAB_ROUTES } from '../../apps/mobile/src/shell/tab-pager';

test('a stack page takes its theme section from its own route, like the path the web shows for it', () => {
  assert.equal(sectionOfRoute('jogos/[id]/index'), 'buscar');
  assert.equal(sectionOfRoute('jogos/[id]/registros'), 'buscar');
  assert.equal(sectionOfRoute('c/[slug]/index'), 'clube');
  assert.equal(sectionOfRoute('c/[slug]/loja'), 'clube');
  assert.equal(sectionOfRoute('clubes'), 'clube');
  assert.equal(sectionOfRoute('listas/[id]'), 'biblioteca');
  assert.equal(sectionOfRoute('biblioteca/diario'), 'biblioteca');
  assert.equal(sectionOfRoute('novidades/index'), 'inicio');
  assert.equal(sectionOfRoute('goty-2026'), 'inicio');
  assert.equal(sectionOfRoute('perfil/[id]/index'), null);
  assert.equal(sectionOfRoute('conta/aparencia'), null);
  assert.equal(sectionOfRoute('(tabs)'), null, 'the tab pages set their own section');
});

test('each main tab page has the section of its own path, whatever is on screen', () => {
  const sections = TAB_ROUTES.map((tab) => sectionOfPath(TAB_HREFS[tab]));
  assert.deepEqual(sections, ['inicio', 'clube', 'buscar', 'biblioteca']);
  for (const tab of TAB_ROUTES) assert.equal(sectionOfPath(`/${tab}`), sectionOfPath(TAB_HREFS[tab]));
});
