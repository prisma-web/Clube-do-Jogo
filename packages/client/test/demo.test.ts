import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { createDataClient, type DiaryGame } from '@clube-do-jogo/data';
import { demoGames } from '@clube-do-jogo/domain/demo';
import { resetDemoSession } from '../src/demo';
import { demoDiary, demoFavoriteEntries, demoShelves } from '../src/demo-diary';
import { favoriteActions } from '../src/favorites';
import { registroActions } from '../src/registros';
import type { ClientSession } from '../src/session';

const userId = 'demo-user';
const month = '2026-12';
const celeste: DiaryGame = { id: 'celeste', title: 'Celeste', image_url: null };

test('leaving the demo forgets its library, favorites and votes, so the next demo starts clean', async () => {
  const session: ClientSession = {
    ready: true,
    userId,
    isDemo: true,
    sessionEpoch: 1,
    dataClient: createDataClient(),
    supabase: () => null,
    clubSupabase: () => null,
    newId: () => 'id',
    notify: { show: () => undefined, dismiss: () => undefined },
  };
  const queryClient = new QueryClient();
  const voted = demoGames[2];
  const choiceOf = async () =>
    (await session.dataClient.readRanking({ userId, isDemo: true, month, historical: false })).find((row) => row.game.id === voted.id)?.myChoice ?? null;
  const before = await choiceOf();

  await registroActions(session, queryClient).act(celeste, 'start');
  await favoriteActions(session, queryClient).setFavorite(celeste, true, { quiet: true });
  await session.dataClient.setVote({ userId, isDemo: true, month, gameId: voted.id, choice: before === 'neutral' ? 'not_interested' : 'neutral', reason: null });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(demoShelves().some((entry) => entry.game.id === celeste.id));
  assert.ok(demoDiary().entries.some((entry) => entry.game_id === celeste.id));
  assert.ok(demoFavoriteEntries().some((entry) => entry.game.id === celeste.id));
  assert.notEqual(await choiceOf(), before);

  resetDemoSession(session.dataClient);

  assert.deepEqual(demoShelves(), []);
  assert.deepEqual(demoDiary().entries, []);
  assert.deepEqual(demoFavoriteEntries(), []);
  assert.equal(await choiceOf(), before);
  queryClient.clear();
});
