import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createAdminDataClient, type ClubGameChangeMode, type ClubGameChangePreview, type ClubGameUndoPreview, type DataSupabaseClient } from '@clube-do-jogo/data';
import { keys } from './keys';
import { useClientSession } from './session';

export interface ClubGamePush {
  clubId: string;
  gameId: string;
  month: string;
  mode: ClubGameChangeMode;
  closedMonth?: string | null;
}

export interface ClubGameDeps {
  clientFor: (clubId: string) => DataSupabaseClient | null;
  push: (input: ClubGamePush) => void;
}

export function useClubGameAdmin(clubId: string, deps: ClubGameDeps) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  return useMemo(() => {
    const client = createAdminDataClient({ supabase: session.isDemo ? null : deps.clientFor(clubId), clubId, demo: session.dataClient.demo, demoScope: String(session.sessionEpoch) });
    const scope = { userId: session.userId ?? '', isDemo: session.isDemo };
    const refresh = (gameId?: string) => {
      void queryClient.invalidateQueries({ queryKey: ['club'] });
      void queryClient.invalidateQueries({ queryKey: keys.clubCards(session) });
      void queryClient.invalidateQueries({ queryKey: keys.pendingVotes(session) });
      if (gameId) void queryClient.invalidateQueries({ queryKey: keys.gameClubs(session, gameId) });
    };
    return {
      preview: (gameId: string, mode: ClubGameChangeMode) => client.previewClubGameChange({ ...scope, gameId, mode }),
      async set(preview: ClubGameChangePreview) {
        const result = await client.setClubGame({ ...scope, preview });
        if (!session.isDemo && result.outcome === 'applied') deps.push({ clubId, gameId: result.gameId, month: result.month, mode: preview.mode, closedMonth: preview.activeCycle?.month });
        refresh(preview.gameId);
        return result;
      },
      previewUndo: (eventId: string) => client.previewClubGameUndo({ ...scope, eventId }),
      async undo(preview: ClubGameUndoPreview) {
        const result = await client.undoClubGameChange({ ...scope, preview, forceDelete: false });
        refresh();
        return result;
      },
      async redo(eventId: string) {
        const result = await client.redoClubGameChange({ ...scope, eventId });
        refresh();
        return result;
      },
    };
  }, [clubId, deps, queryClient, session]);
}
