import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { createSupabaseDataPort, createDataClient, type DataSupabaseClient, type DiaryGame, type FavoriteEntry, type GameMarksSnapshot } from '@clube-do-jogo/data';
import { demoFavoriteEntries } from '../src/demo-diary';
import { favoriteActions } from '../src/favorites';
import { keys } from '../src/keys';
import type { ClientSession, Toast } from '../src/session';

const hades: DiaryGame = { id: 'hades', title: 'Hades', image_url: null };
const gris: DiaryGame = { id: 'gris', title: 'Gris', image_url: null };
const favorite = (game: DiaryGame, position: number | null): FavoriteEntry => ({ game, position, created_at: '2026-12-01T00:00:00.000Z' });

function setup(overrides: Partial<ClientSession> = {}) {
  const toasts: Toast[] = [];
  const session: ClientSession = {
    ready: true,
    userId: 'demo-user',
    isDemo: true,
    sessionEpoch: 1,
    dataClient: createDataClient(),
    dataPort: () => null,
    newId: () => 'new-id',
    notify: { show: (toast) => void toasts.push(toast), dismiss: () => undefined },
    ...overrides,
  };
  const queryClient = new QueryClient();
  return { session, queryClient, toasts, actions: favoriteActions(session, queryClient), list: () => queryClient.getQueryData<FavoriteEntry[]>(keys.favorites(session)) };
}

test('a demo favorite shows in the cached list and in the demo store, and undo takes it out', async () => {
  const { queryClient, session, toasts, actions, list } = setup();
  queryClient.setQueryData<FavoriteEntry[]>(keys.favorites(session), [favorite(gris, 1)]);
  assert.equal(await actions.setFavorite(hades, true), true);
  assert.deepEqual(list()?.map((entry) => entry.game.id), ['gris', 'hades']);
  assert.equal(queryClient.getQueryData(keys.favorite(session, 'hades')), true);
  assert.ok(demoFavoriteEntries().some((entry) => entry.game.id === 'hades'));
  toasts[0].undo?.();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(list()?.map((entry) => entry.game.id), ['gris']);
  assert.equal(demoFavoriteEntries().some((entry) => entry.game.id === 'hades'), false);
  queryClient.clear();
});

test('a favorite does not create a list that was never loaded', async () => {
  const { actions, list, queryClient } = setup();
  await actions.setFavorite(gris, true, { quiet: true });
  assert.equal(list(), undefined);
  queryClient.clear();
});

test('a failed favorite puts the list and the mark back', async () => {
  const refused = { from: () => ({ upsert: () => Promise.resolve({ error: { code: '42501', message: 'denied' } }) }) } as unknown as DataSupabaseClient;
  const { queryClient, session, toasts, actions, list } = setup({ userId: 'user-1', isDemo: false, dataPort: () => createSupabaseDataPort(refused) });
  queryClient.setQueryData<FavoriteEntry[]>(keys.favorites(session), [favorite(gris, 1)]);
  assert.equal(await actions.setFavorite(hades, true), false);
  assert.deepEqual(list()?.map((entry) => entry.game.id), ['gris']);
  assert.equal(queryClient.getQueryData(keys.favorite(session, 'hades')), false);
  assert.equal(toasts.at(-1)?.tone, 'error');
  queryClient.clear();
});

test('a favorite and its undo update the compact marks every game card reads', async () => {
  const { queryClient, session, toasts, actions } = setup();
  queryClient.setQueryData<GameMarksSnapshot>(keys.marks(session), { status: [['gris', 'playing']], favorites: ['gris'] });
  assert.equal(await actions.setFavorite(hades, true), true);
  assert.deepEqual(queryClient.getQueryData<GameMarksSnapshot>(keys.marks(session))?.favorites, ['gris', 'hades']);
  toasts[0].undo?.();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(queryClient.getQueryData<GameMarksSnapshot>(keys.marks(session)), { status: [['gris', 'playing']], favorites: ['gris'] });
});
