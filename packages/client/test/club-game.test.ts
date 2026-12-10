import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { createDataClient, type AdminMutationOutcome, type ClubGameChangePreview } from '@clube-do-jogo/data';
import { clubGameAdmin, type ClubGameAdminClient, type ClubGamePush } from '../src/club-game';
import type { ClientSession } from '../src/session';

const preview: ClubGameChangePreview = {
  gameId: 'game-2',
  mode: 'current',
  activeCycle: { month: '2026-12', gameId: 'game-1', updatedAt: null },
  targetMonth: '2026-12',
};

function session(isDemo: boolean): ClientSession {
  return {
    ready: true,
    userId: 'admin-1',
    isDemo,
    sessionEpoch: 1,
    dataClient: createDataClient(),
    supabase: () => null,
    clubSupabase: () => null,
    newId: () => 'id',
    notify: { show: () => undefined, dismiss: () => undefined },
  };
}

function fakeClient(outcome: AdminMutationOutcome): ClubGameAdminClient {
  return {
    previewClubGameChange: async () => preview,
    setClubGame: async ({ preview: chosen }) => ({ month: chosen.targetMonth, gameId: chosen.gameId, status: 'active', undoEventId: 'event-1', outcome }),
    previewClubGameUndo: async () => null,
    undoClubGameChange: async () => ({ status: 'removed', redoEventId: 'event-1', redoExpiresAt: '2026-12-10T12:05:00.000Z', outcome }),
    redoClubGameChange: async () => ({ month: '2026-12', gameId: 'game-2', status: 'active', undoEventId: 'event-2', outcome }),
  };
}

async function pushesAfterSet(outcome: AdminMutationOutcome, isDemo: boolean) {
  const pushes: ClubGamePush[] = [];
  const admin = clubGameAdmin({ client: fakeClient(outcome), session: session(isDemo), queryClient: new QueryClient(), clubId: 'club-1', push: (input) => void pushes.push(input) });
  await admin.set(preview);
  return pushes;
}

test('an applied change of the club game notifies the members once', async () => {
  assert.deepEqual(await pushesAfterSet('applied', false), [{ clubId: 'club-1', gameId: 'game-2', month: '2026-12', mode: 'current', closedMonth: '2026-12' }]);
});

test('a reconciled change does not notify again', async () => {
  assert.deepEqual(await pushesAfterSet('reconciled', false), []);
});

test('the demo never notifies', async () => {
  assert.deepEqual(await pushesAfterSet('applied', true), []);
});
