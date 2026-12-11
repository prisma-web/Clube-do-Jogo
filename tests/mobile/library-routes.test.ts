import assert from 'node:assert/strict';
import test from 'node:test';
import { libraryListHref } from '@clube-do-jogo/domain';
import { appPath, isTabPath } from '../../apps/mobile/src/lib/nav-intent';

test('a library list opens as its own page, not as the tab', () => {
  assert.equal(appPath(libraryListHref('playing')), '/biblioteca/lista?lista=jogando');
  assert.equal(appPath('/biblioteca/jogos?status=want'), '/biblioteca/lista?status=want');
  assert.equal(appPath('/diario?aba=favoritos'), '/biblioteca/lista?favoritos=1');
  assert.equal(isTabPath('/biblioteca/lista?lista=todos'), false);
});

test('the library tabs stay on the tab route', () => {
  assert.equal(appPath('/biblioteca'), '/biblioteca');
  assert.equal(appPath('/biblioteca?aba=diario'), '/biblioteca?aba=diario');
});
