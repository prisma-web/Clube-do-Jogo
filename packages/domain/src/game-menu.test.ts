import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameLog } from './diary';
import { addToVoteStep, gameMenuItems, registroMenu, tabMenu, TAB_MENU_MAX_CLUBS, type TabMenuClub } from './game-menu';

const registro = (id: string, fields: Partial<GameLog> = {}): GameLog => ({
  id, user_id: 'u', game_id: 'g', played_on: '2026-12-01', status_after: 'finished', rating: 8, liked: false, review: null, spoiler: false, platform: null,
  replay: false, visibility: 'public', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', started_on: null, started_precision: null, ended_precision: 'day', ...fields,
});

const clubs = (n: number): TabMenuClub[] => Array.from({ length: n }, (_, i) => ({ id: `id-${i + 1}`, slug: `clube-${i + 1}`, name: `Clube ${i + 1}` }));
const noClubs = { clubs: [], currentClubId: null, unread: 0 };

test('game menu without status offers log, favorite and list', () => {
  assert.deepEqual(gameMenuItems({ status: null, favorite: false, inClubs: false }), [
    { key: 'log', label: 'Registrar', hint: undefined },
    { key: 'favorite', label: 'Favoritar', short: 'Favorito', active: false },
    { key: 'list', label: 'Adicionar a uma lista', short: 'Lista' },
  ]);
});

test('game menu shows the status as a hint, the favorite toggle and the vote item only in clubs', () => {
  const items = gameMenuItems({ status: 'playing', favorite: true, inClubs: true });
  assert.deepEqual(items.map((item) => item.key), ['log', 'favorite', 'list', 'vote']);
  assert.equal(items[0].hint, 'Jogando');
  assert.deepEqual(items[1], { key: 'favorite', label: 'Remover dos favoritos', short: 'Favorito', active: true });
  assert.deepEqual(items[3], { key: 'vote', label: 'Adicionar à votação', short: 'Votação' });
});

test('registro menu with no status offers want and the first actions', () => {
  const menu = registroMenu({ status: null, registros: [] });
  assert.equal(menu.title, 'Registrar');
  assert.deepEqual(menu.items.map((item) => item.key), ['want', ...menu.actions.map((action) => action.id)]);
  assert.deepEqual(menu.items[0], { key: 'want', label: 'Quero jogar', active: false });
  assert.deepEqual(menu.actions.map((action) => action.id), ['add', 'start']);
  assert.equal(menu.items.find((item) => item.key === 'start')?.short, 'Comecei');
});

test('registro menu for a wanted game marks want as active', () => {
  const menu = registroMenu({ status: 'want', registros: [] });
  assert.equal(menu.title, 'Quero jogar');
  assert.equal(menu.items[0].active, true);
});

test('registro menu for a finished game lists registros, has no want and offers replay', () => {
  const menu = registroMenu({ status: 'finished', registros: [registro('r1')] });
  assert.equal(menu.title, 'Finalizado');
  assert.deepEqual(menu.items.map((item) => item.key), ['registros', ...menu.actions.map((action) => action.id)]);
  assert.deepEqual(menu.items[0], { key: 'registros', label: 'Seus registros', short: 'Registros' });
  assert.equal(menu.items.find((item) => item.key === 'replay')?.short, 'De novo');
  assert.ok(!menu.items.some((item) => item.key === 'want' || item.key === 'rate'));
});

test('registro menu asks for a rating when the latest registro has none', () => {
  const menu = registroMenu({ status: 'finished', registros: [registro('r1', { rating: null })] });
  assert.ok(menu.actions.some((action) => action.id === 'rate'));
});

test('add to vote branches', () => {
  assert.equal(addToVoteStep({ isDemo: true, signedIn: true, clubCount: 3 }), 'demo');
  assert.equal(addToVoteStep({ isDemo: true, signedIn: false, clubCount: 0 }), 'demo');
  assert.equal(addToVoteStep({ isDemo: false, signedIn: false, clubCount: 2 }), 'no-clubs');
  assert.equal(addToVoteStep({ isDemo: false, signedIn: true, clubCount: 0 }), 'no-clubs');
  assert.equal(addToVoteStep({ isDemo: false, signedIn: true, clubCount: 1 }), 'single');
  assert.equal(addToVoteStep({ isDemo: false, signedIn: true, clubCount: 2 }), 'pick');
});

test('inicio menu and its unread hint', () => {
  const hint = (unread: number) => tabMenu('inicio', { ...noClubs, unread })?.items[2].hint;
  assert.equal(hint(0), undefined);
  assert.equal(hint(1), '1 nova');
  assert.equal(hint(5), '5 novas');
  assert.equal(hint(99), '99 novas');
  assert.equal(hint(150), '99+ novas');
  const menu = tabMenu('inicio', noClubs);
  assert.equal(menu?.title, 'Início');
  assert.deepEqual(menu?.items.map((item) => [item.key, item.label]), [
    ['/inicio', 'Todos'],
    ['/inicio?ver=amigos', 'Amigos'],
    ['/atividade', 'Notificações'],
  ]);
});

test('clube menu is absent without clubs', () => {
  assert.equal(tabMenu('clube', noClubs), null);
});

test('clube menu of one club lists its pages', () => {
  const menu = tabMenu('clube', { clubs: clubs(1), currentClubId: 'id-1', unread: 0 });
  assert.equal(menu?.title, 'Clube 1');
  assert.deepEqual(menu?.items.map((item) => item.key), [
    '/c/clube-1',
    '/c/clube-1?aba=votacao',
    '/c/clube-1?aba=membros',
    '/c/clube-1?aba=estante',
    '/c/clube-1/encontros',
    '/c/clube-1/conversa',
  ]);
  assert.deepEqual(menu?.items[0], { key: '/c/clube-1', label: 'Clube 1', short: 'Clube' });
  assert.deepEqual(menu?.items.slice(1).map((item) => item.label), ['Votação', 'Membros', 'Estante', 'Encontros', 'Conversa']);
});

test('clube menu of several clubs uses slugs, marks the current one and caps at twelve', () => {
  const two = tabMenu('clube', { clubs: clubs(2), currentClubId: 'id-2', unread: 0 });
  assert.equal(two?.title, 'Seus clubes');
  assert.deepEqual(two?.items, [
    { key: 'clube-1', label: 'Clube 1', active: false },
    { key: 'clube-2', label: 'Clube 2', active: true },
  ]);
  const many = tabMenu('clube', { clubs: clubs(13), currentClubId: 'id-13', unread: 0 });
  assert.equal(many?.items.length, TAB_MENU_MAX_CLUBS);
  assert.equal(many?.items.at(-1)?.key, 'clube-12');
  assert.ok(many?.items.every((item) => item.active === false));
  const unknown = tabMenu('clube', { clubs: clubs(2), currentClubId: null, unread: 0 });
  assert.ok(unknown?.items.every((item) => item.active === false));
});

test('buscar and biblioteca menus', () => {
  const buscar = tabMenu('buscar', noClubs);
  assert.equal(buscar?.title, 'Buscar');
  assert.deepEqual(buscar?.items.map((item) => [item.key, item.label]), [
    ['/jogos?buscar=1', 'Buscar'],
    ['/jogos?em=listas', 'Listas'],
    ['/jogos?em=pessoas', 'Pessoas'],
  ]);
  const library = tabMenu('biblioteca', { ...noClubs, unread: 3 });
  assert.equal(library?.title, 'Biblioteca');
  assert.deepEqual(library?.items.map((item) => [item.key, item.label, item.short]), [
    ['log', 'Registrar um jogo', 'Registrar'],
    ['/biblioteca', 'Jogos', undefined],
    ['/biblioteca?aba=diario', 'Diário', undefined],
    ['/biblioteca?aba=listas', 'Listas', undefined],
  ]);
});
