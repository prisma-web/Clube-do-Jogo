import { useMemo } from 'react';
import {
  useMutation,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  createAdminDataClient,
  type ClubAdminUser,
  type AdminRoleChangeResult,
  type ClubMemberModerationAction,
  type ClubMemberModerationResult,
  type ClubGameChangeMode,
  type ClubGameChangePreview,
  type ClubGameChangeResult,
  type ClubGameUndoPreview,
  type ClubGameUndoResult,
} from '@clube-do-jogo/data';
import type { AppRole, Game } from '@clube-do-jogo/domain';
import { createMobileApiTransport, getMobileClubSupabaseClient, getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from './app-provider';

export type AdminRoleVariables = {
  targetUserId: string;
  role: AppRole;
};

export type AdminMemberModerationVariables = {
  targetUserId: string;
  action: ClubMemberModerationAction;
};

export type ClubGamePreviewVariables = {
  gameId: string;
  mode: ClubGameChangeMode;
};

export type SetClubGameVariables = {
  preview: ClubGameChangePreview;
};

export type ClubGameUndoPreviewVariables = {
  eventId: string;
};

export type UndoClubGameVariables = {
  preview: ClubGameUndoPreview;
  forceDelete: boolean;
};

export type RedoClubGameVariables = {
  eventId: string;
};

function requireUser(userId: string | null): string {
  if (!userId) throw new Error('Entre na sua conta para continuar.');
  return userId;
}

function useAdminDataClient() {
  const context = useAppInternal();
  const client = useMemo(() => createAdminDataClient({
    supabase: getMobileClubSupabaseClient(context.clubId),
    clubId: context.clubId,
    demo: context.dataClient.demo,
    demoScope: String(context.sessionEpoch),
  }), [context.clubId, context.dataClient.demo, context.sessionEpoch]);
  return { client, context };
}

// Best-effort native notices, mirroring the web's setClubGame (`/api/push/club-game` and, when a
// cycle closes, `/api/push/rewards`). The decision is already saved when these run.
function notifyClubGameChange(clubId: string, gameId: string, month: string, closedMonth: string | null) {
  const transport = createMobileApiTransport(getMobileSupabaseClient());
  const post = (path: string, body: Record<string, string>) => void transport.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {});
  post('/api/push/club-game', { clubId, gameId, month });
  if (closedMonth) post('/api/push/rewards', { clubId, clubMonth: closedMonth });
}

function scope(context: ReturnType<typeof useAppInternal>) {
  return { userId: requireUser(context.userId), isDemo: context.isDemo };
}

function requireCurrentSession(context: ReturnType<typeof useAppInternal>, epoch: number): void {
  if (!context.isSessionCurrent(epoch)) throw new Error('Sua sessão mudou. Tente novamente.');
}

async function invalidateRoleQueries(context: ReturnType<typeof useAppInternal>, epoch: number, refreshProfile: boolean): Promise<void> {
  if (!context.isSessionCurrent(epoch)) return;
  await Promise.all([
    context.queryClient.invalidateQueries({ queryKey: ['admin-users', epoch] }),
    context.queryClient.invalidateQueries({ queryKey: ['profile', epoch] }),
  ]);
  if (refreshProfile && context.isSessionCurrent(epoch)) await context.refresh();
}

async function invalidateCycleQueries(context: ReturnType<typeof useAppInternal>, epoch: number, selectedMonth?: string): Promise<void> {
  if (!context.isSessionCurrent(epoch)) return;
  await context.refresh({ selectedMonth });
  if (!context.isSessionCurrent(epoch)) return;
  await Promise.all([
    'admin-cycle',
    'game-of-month',
    'game',
    'ranking',
    'progress',
    'library',
    'discovery',
    'rewards',
    'comments',
    'notes',
  ].map(prefix => context.queryClient.invalidateQueries({ queryKey: [prefix, epoch] })));
}

export function useAdminUsers(): UseQueryResult<ClubAdminUser[], Error> {
  const { client, context } = useAdminDataClient();
  const userId = context.userId;
  return useQuery<ClubAdminUser[], Error>({
    queryKey: ['admin-users', context.sessionEpoch, userId, context.isDemo],
    enabled: context.ready && Boolean(userId) && context.isAdmin,
    queryFn: () => client.readAdminUsers({ userId: requireUser(userId), isDemo: context.isDemo }),
  });
}

export function useAdminGameOptions(search: string): UseQueryResult<Game[], Error> {
  const { client, context } = useAdminDataClient();
  const userId = context.userId;
  const epoch = context.sessionEpoch;
  const normalizedSearch = search.trim();
  const key = ['admin-game-options', epoch, userId, context.isDemo, normalizedSearch] as const;
  return useQuery<Game[], Error>({
    queryKey: key,
    enabled: context.ready && Boolean(userId) && context.isAdmin,
    queryFn: async () => {
      requireCurrentSession(context, epoch);
      const games = await client.readGameOptions({ ...scope(context), search: normalizedSearch, limit: 25 });
      requireCurrentSession(context, epoch);
      return games;
    },
  });
}

export function useSetAdminUserRole(): UseMutationResult<AdminRoleChangeResult, Error, AdminRoleVariables> {
  const { client, context } = useAdminDataClient();
  const epoch = context.sessionEpoch;
  const currentUserId = context.userId;
  return useMutation<AdminRoleChangeResult, Error, AdminRoleVariables>({
    mutationFn: input => {
      requireCurrentSession(context, epoch);
      return client.setUserRole({ ...scope(context), ...input });
    },
    onSuccess: (_result, input) => invalidateRoleQueries(context, epoch, input.targetUserId === currentUserId),
  });
}

export function useModerateAdminMember(): UseMutationResult<ClubMemberModerationResult, Error, AdminMemberModerationVariables> {
  const { client, context } = useAdminDataClient();
  const epoch = context.sessionEpoch;
  return useMutation<ClubMemberModerationResult, Error, AdminMemberModerationVariables>({
    mutationFn: input => {
      requireCurrentSession(context, epoch);
      return client.moderateMember({ ...scope(context), ...input });
    },
    onSuccess: () => invalidateRoleQueries(context, epoch, false),
  });
}

export function usePreviewClubGameChange(): UseMutationResult<ClubGameChangePreview, Error, ClubGamePreviewVariables> {
  const { client, context } = useAdminDataClient();
  const epoch = context.sessionEpoch;
  return useMutation<ClubGameChangePreview, Error, ClubGamePreviewVariables>({
    mutationFn: input => {
      requireCurrentSession(context, epoch);
      return client.previewClubGameChange({ ...scope(context), ...input });
    },
  });
}

export function useSetClubGame(): UseMutationResult<ClubGameChangeResult, Error, SetClubGameVariables> {
  const { client, context } = useAdminDataClient();
  const epoch = context.sessionEpoch;
  return useMutation<ClubGameChangeResult, Error, SetClubGameVariables>({
    mutationFn: input => {
      requireCurrentSession(context, epoch);
      return client.setClubGame({ ...scope(context), ...input });
    },
    onSuccess: (result, input) => {
      if (!context.isDemo && context.clubId && result.outcome === 'applied' && context.isSessionCurrent(epoch)) {
        const closedMonth = input.preview.mode === 'next' ? input.preview.activeCycle?.month || null : null;
        notifyClubGameChange(context.clubId, result.gameId, result.month, closedMonth);
      }
      return invalidateCycleQueries(context, epoch, result.month);
    },
  });
}

export function usePreviewClubGameUndo(): UseMutationResult<ClubGameUndoPreview | null, Error, ClubGameUndoPreviewVariables> {
  const { client, context } = useAdminDataClient();
  const epoch = context.sessionEpoch;
  return useMutation<ClubGameUndoPreview | null, Error, ClubGameUndoPreviewVariables>({
    mutationFn: input => {
      requireCurrentSession(context, epoch);
      return client.previewClubGameUndo({ ...scope(context), ...input });
    },
  });
}

export function useUndoClubGameChange(): UseMutationResult<ClubGameUndoResult, Error, UndoClubGameVariables> {
  const { client, context } = useAdminDataClient();
  const epoch = context.sessionEpoch;
  return useMutation<ClubGameUndoResult, Error, UndoClubGameVariables>({
    mutationFn: input => {
      requireCurrentSession(context, epoch);
      return client.undoClubGameChange({ ...scope(context), ...input });
    },
    onSuccess: result => invalidateCycleQueries(context, epoch, result.month),
  });
}

export function useRedoClubGameChange(): UseMutationResult<ClubGameChangeResult, Error, RedoClubGameVariables> {
  const { client, context } = useAdminDataClient();
  const epoch = context.sessionEpoch;
  return useMutation<ClubGameChangeResult, Error, RedoClubGameVariables>({
    mutationFn: input => {
      requireCurrentSession(context, epoch);
      return client.redoClubGameChange({ ...scope(context), ...input });
    },
    onSuccess: result => invalidateCycleQueries(context, epoch, result.month),
  });
}
