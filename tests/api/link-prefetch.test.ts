import test from 'node:test';
import assert from 'node:assert/strict';
import { prefetchPath } from '../../apps/web/src/lib/link-prefetch';

const here = 'https://clube.test/jogos?em=jogos';

test('a link is prepared by its page, without the query or the hash', () => {
  assert.equal(prefetchPath('/entrar?next=%2Fjogos', here), '/entrar');
  assert.equal(prefetchPath('/goty-2026?aba=seu-goty#topo', here), '/goty-2026');
});

test('the page already open and other sites are never prepared', () => {
  assert.equal(prefetchPath('/jogos', here), null);
  assert.equal(prefetchPath('/jogos?genero=rpg', here), null);
  assert.equal(prefetchPath('https://example.com/jogos/1', here), null);
});
