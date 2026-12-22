import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { coverFit } from '@clube-do-jogo/domain';
import { coverBootScript } from '../../apps/web/src/lib/cover-boot';
import { memberBootScript } from '../../apps/web/src/lib/member-hint';
import { isSeededPath, seededPageBootScript } from '../../apps/web/src/lib/seeded-page';

function boot({ cookie = '', search = '', view = null as string | null }) {
  const dataset: Record<string, string> = {};
  vm.runInNewContext(`${memberBootScript};${seededPageBootScript}`, {
    document: { cookie, documentElement: { dataset } },
    location: { search },
    localStorage: { getItem: (key: string) => (key === 'clube-do-jogo:explorar-view' ? view : null) },
  });
  return { ...dataset };
}

test('only Início and Buscar open with games in the HTML', () => {
  assert.deepEqual(['/inicio', '/jogos', '/', '/jogos/gris', '/biblioteca'].map(isSeededPath), [true, true, false, false, false]);
});

test('a returning member is recognised before the first paint, and nobody else is', () => {
  assert.deepEqual(boot({ cookie: 'tema=neon; clube-membro=1' }), { bootMember: '1' });
  assert.deepEqual(boot({ cookie: 'tema=neon' }), {});
  assert.deepEqual(boot({ cookie: 'clube-membro=' }), {});
});

test('the games in the HTML stay hidden when the address or the saved view asks for something else', () => {
  for (const search of ['?ordem=rated', '?q=zelda', '?em=listas', '?ver=amigos', '?utm_source=x&genero=rpg', '?console=48', '?ano=2020'])
    assert.deepEqual(boot({ search }), { bootWait: '1' }, search);
  assert.deepEqual(boot({ view: 'list' }), { bootWait: '1' });
  for (const search of ['', '?utm_source=x', '?server=1']) assert.deepEqual(boot({ search, view: 'grid' }), {}, search);
});

function load(naturalWidth: number, naturalHeight: number, { className = 'ui-cover-art', cover = 'pending' } = {}) {
  const style: Record<string, string> = {};
  const frame = { dataset: { cover }, style: { setProperty: (name: string, value: string) => (style[name] = value) } };
  let listener: (event: unknown) => void = () => assert.fail('no listener');
  let capture = false;
  vm.runInNewContext(coverBootScript, {
    document: { addEventListener: (type: string, run: typeof listener, phase: boolean) => type === 'load' && ((listener = run), (capture = phase)) },
  });
  assert.equal(capture, true, 'load does not bubble');
  listener({ target: { className, naturalWidth, naturalHeight, closest: () => frame } });
  return { cover: frame.dataset.cover, style };
}

test('a cover that arrives before React is framed the way React will frame it', () => {
  for (const [width, height] of [[600, 900], [600, 800], [660, 800], [920, 430], [1920, 1080]])
    assert.equal(load(width, height).cover, coverFit(width / height), `${width}x${height}`);
  assert.deepEqual(load(1600, 800).style, { '--cover-aspect': '2' });
  assert.deepEqual(load(600, 900).style, {});
});

test('other images and covers already framed are left alone', () => {
  assert.equal(load(1600, 800, { className: 'avatar' }).cover, 'pending');
  assert.equal(load(1600, 800, { cover: 'bare' }).cover, 'bare');
});
