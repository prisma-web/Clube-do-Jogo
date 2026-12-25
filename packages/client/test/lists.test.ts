import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { createDataClient, type DiaryGame, type ListMembership, type ListSummary } from '@clube-do-jogo/data';
import { keys } from '../src/keys';
import { listMembershipActions } from '../src/lists';
import type { ClientSession, Toast } from '../src/session';

const game: DiaryGame = { id: 'game-1', title: 'Outer Wilds', image_url: null };
const list: ListSummary = {
  id: 'list-1',
  owner_id: 'demo-user',
  title: 'Favoritos',
  description: null,
  ranked: false,
  visibility: 'public',
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
  item_count: 2,
  covers: [],
};

function setup() {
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
  };
  const queryClient = new QueryClient();
  queryClient.setQueryData(keys.lists(session, 'demo-user'), [list]);
  const key = keys.listMemberships(session, game.id);
  const memberships = () => queryClient.getQueryData<ListMembership[]>(key);
  return { queryClient, toasts, memberships, actions: listMembershipActions(session, queryClient, game), load: (value: ListMembership[]) => queryClient.setQueryData(key, value) };
}

test('a list cannot be toggled before the memberships load', async () => {
  const { actions, toasts, memberships } = setup();
  assert.equal(await actions.toggle(list), false);
  assert.equal(memberships(), undefined);
  assert.deepEqual(toasts, []);
});

test('adding to a list marks it and the toast undo unmarks it', async () => {
  const { actions, toasts, memberships, load } = setup();
  load([]);
  assert.equal(await actions.toggle(list), true);
  assert.deepEqual(memberships(), [{ list_id: 'list-1', position: 1, note: null }]);
  assert.equal(toasts.length, 1);
  toasts[0].undo?.();
  assert.deepEqual(memberships(), []);
});

test('removing from a list unmarks it and the toast undo puts it back in place', async () => {
  const { actions, toasts, memberships, load } = setup();
  load([{ list_id: 'list-1', position: 1, note: 'favorito' }]);
  assert.equal(await actions.toggle(list), true);
  assert.deepEqual(memberships(), []);
  toasts[0].undo?.();
  assert.deepEqual(memberships(), [{ list_id: 'list-1', position: 1, note: 'favorito' }]);
});

test('a second tap while the first is saving is ignored', async () => {
  const { actions, memberships, load } = setup();
  load([]);
  const first = actions.toggle(list);
  assert.equal(await actions.toggle(list), false);
  assert.equal(await first, true);
  assert.deepEqual(memberships(), [{ list_id: 'list-1', position: 1, note: null }]);
});

test('a game added to a ranked list goes after the last rank', async () => {
  const { actions, memberships, load } = setup();
  load([]);
  assert.equal(await actions.toggle({ ...list, ranked: true }), true);
  assert.deepEqual(memberships(), [{ list_id: 'list-1', position: 3, note: null }]);
});
